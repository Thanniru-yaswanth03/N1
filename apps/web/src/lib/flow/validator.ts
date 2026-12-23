import { getFlowOperationDescriptor } from './node-catalog';
import {
  FLOW_MAX_CONCURRENCY,
  FLOW_SCHEMA_VERSION,
  arePortTypesCompatible,
  type FlowGraphDefinition,
} from './types';

export interface FlowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  topologicalOrder: string[];
}

export function getFlowInputReadiness(
  graph: FlowGraphDefinition,
  stagedInputCount: number
): { requiresFiles: boolean; isPhotoWorkflow: boolean; ready: boolean; message: string | null } {
  const hasFileInputNode = graph.nodes.some(n => n.typeId === 'flow.input.files');
  const isPhotoWorkflow = graph.nodes.some(n => n.typeId.startsWith('flow.image.'));
  if (!hasFileInputNode) {
    return { requiresFiles: false, isPhotoWorkflow, ready: true, message: null };
  }
  if (stagedInputCount > 0) {
    return { requiresFiles: true, isPhotoWorkflow, ready: true, message: null };
  }
  return {
    requiresFiles: true,
    isPhotoWorkflow,
    ready: false,
    message: isPhotoWorkflow
      ? 'Choose at least one photo to start.'
      : 'Choose at least one file to start.',
  };
}

export function validateFlowGraph(graph: FlowGraphDefinition): FlowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (graph.schemaVersion !== FLOW_SCHEMA_VERSION) {
    errors.push(
      `Unsupported workflow schemaVersion "${String(graph.schemaVersion)}". Expected "${FLOW_SCHEMA_VERSION}".`
    );
  }

  if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    errors.push('Workflow must contain at least one node.');
    return { valid: false, errors, warnings, topologicalOrder: [] };
  }

  const nodeIds = new Set<string>();
  const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));

  for (const node of graph.nodes) {
    if (!node.id || typeof node.id !== 'string') {
      errors.push('Node has missing or invalid string ID.');
      continue;
    }
    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate node identifier "${node.id}".`);
    }
    nodeIds.add(node.id);

    const desc = getFlowOperationDescriptor(node.typeId);
    if (!desc) {
      errors.push(`Unknown or disallowed operation type "${node.typeId}" on node "${node.label}".`);
      continue;
    }

    // Config sanity validation for known risky/bounds fields
    if (node.typeId === 'flow.control.branch') {
      const rule = String(node.config?.rule ?? '');
      if (
        !['extension-in', 'mime-starts-with', 'min-size-bytes', 'max-size-bytes', 'text-contains'].includes(
          rule
        )
      ) {
        errors.push(`Node "${node.label}": invalid branch predicate rule "${rule}".`);
      }
    }
    if (node.typeId === 'flow.media.video-transcode' && node.config?.outputFormat === 'gif') {
      const trimEnd = Number(node.config?.trimEndSec ?? 5);
      const trimStart = Number(node.config?.trimStartSec ?? 0);
      if (trimEnd - trimStart > 12) {
        errors.push(`Node "${node.label}": GIF clip duration exceeds safe 12s cap.`);
      }
    }
  }

  const edgeIds = new Set<string>();
  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
    inDegree.set(id, 0);
  }

  const wiredInputs = new Map<string, Set<string>>();

  for (const edge of graph.edges ?? []) {
    if (!edge.id || edgeIds.has(edge.id)) {
      errors.push(`Duplicate or empty edge identifier "${edge.id}".`);
      continue;
    }
    edgeIds.add(edge.id);

    const srcNode = nodeMap.get(edge.source);
    const tgtNode = nodeMap.get(edge.target);
    if (!srcNode || !tgtNode) {
      errors.push(`Edge "${edge.id}" references missing node ("${edge.source}" -> "${edge.target}").`);
      continue;
    }
    if (edge.source === edge.target) {
      errors.push(`Self-loop detected on node "${srcNode.label}". Cycles are prohibited.`);
      continue;
    }

    const srcDesc = getFlowOperationDescriptor(srcNode.typeId);
    const tgtDesc = getFlowOperationDescriptor(tgtNode.typeId);
    if (!srcDesc || !tgtDesc) continue;

    const srcPort = srcDesc.outputs.find(p => p.id === edge.sourceHandle);
    const tgtPort = tgtDesc.inputs.find(p => p.id === edge.targetHandle);
    if (!srcPort) {
      errors.push(`Edge "${edge.id}": unknown output port "${edge.sourceHandle}" on "${srcNode.label}".`);
      continue;
    }
    if (!tgtPort) {
      errors.push(`Edge "${edge.id}": unknown input port "${edge.targetHandle}" on "${tgtNode.label}".`);
      continue;
    }
    if (!arePortTypesCompatible(srcPort.type, tgtPort.type)) {
      errors.push(
        `Incompatible port types on edge "${srcNode.label}.${srcPort.id} (${srcPort.type})" -> "${tgtNode.label}.${tgtPort.id} (${tgtPort.type})".`
      );
      continue;
    }

    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    if (!wiredInputs.has(edge.target)) wiredInputs.set(edge.target, new Set());
    wiredInputs.get(edge.target)!.add(edge.targetHandle);
  }

  // Required input check
  for (const node of graph.nodes) {
    const desc = getFlowOperationDescriptor(node.typeId);
    if (!desc) continue;
    const wired = wiredInputs.get(node.id) ?? new Set();
    for (const inputPort of desc.inputs) {
      if (inputPort.required && !wired.has(inputPort.id)) {
        errors.push(`Node "${node.label}" is missing required input "${inputPort.label}".`);
      }
    }
  }

  // Kahn topological sort to detect cycles deterministically
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const topologicalOrder: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topologicalOrder.push(cur);
    for (const next of adjacency.get(cur) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (topologicalOrder.length < nodeIds.size) {
    const cycleNodes = Array.from(nodeIds)
      .filter(id => !topologicalOrder.includes(id))
      .map(id => nodeMap.get(id)?.label ?? id);
    errors.push(
      `Workflow contains a cycle involving: ${cycleNodes.join(', ')}. Directed acyclic graphs (DAGs) only.`
    );
  }

  if (
    !Number.isInteger(graph.maxConcurrency) ||
    graph.maxConcurrency < 1 ||
    graph.maxConcurrency > FLOW_MAX_CONCURRENCY
  ) {
    warnings.push(
      `Concurrency clamped cleanly to bounded browser budget (1–${FLOW_MAX_CONCURRENCY}).`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    topologicalOrder: errors.length === 0 ? topologicalOrder : [],
  };
}

export function serializeFlowGraphJson(graph: FlowGraphDefinition): string {
  return JSON.stringify(graph, null, 2);
}

/**
 * Parses and validates imported workflow JSON strictly without ever executing nodes automatically.
 */
export function parseAndValidateImportedFlow(rawJson: string): {
  ok: boolean;
  graph?: FlowGraphDefinition;
  errors: string[];
  warnings: string[];
} {
  let raw: unknown;
  try {
    raw = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Imported workflow must be a JSON object.'], warnings: [] };
  }

  const obj = raw as Record<string, unknown>;
  const normalized: FlowGraphDefinition = {
    schemaVersion:
      obj.schemaVersion === FLOW_SCHEMA_VERSION ? FLOW_SCHEMA_VERSION : ('' as typeof FLOW_SCHEMA_VERSION),
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `flow-${Date.now()}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported Workflow',
    failurePolicy:
      obj.failurePolicy === 'skip-failed-branches' ? 'skip-failed-branches' : 'stop-on-error',
    maxConcurrency:
      typeof obj.maxConcurrency === 'number'
        ? Math.max(1, Math.min(FLOW_MAX_CONCURRENCY, Math.round(obj.maxConcurrency)))
        : 2,
    nodes: Array.isArray(obj.nodes)
      ? obj.nodes.map(n => {
          const item = (n ?? {}) as Record<string, unknown>;
          const pos = (item.position ?? {}) as Record<string, unknown>;
          return {
            id: typeof item.id === 'string' ? item.id : '',
            typeId: typeof item.typeId === 'string' ? item.typeId : '',
            label: typeof item.label === 'string' ? item.label : String(item.typeId ?? 'Node'),
            position: {
              x: typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : 80,
              y: typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : 80,
            },
            config:
              item.config && typeof item.config === 'object' && !Array.isArray(item.config)
                ? { ...(item.config as Record<string, unknown>) }
                : {},
          };
        })
      : [],
    edges: Array.isArray(obj.edges)
      ? obj.edges.map(e => {
          const item = (e ?? {}) as Record<string, unknown>;
          return {
            id: typeof item.id === 'string' ? item.id : '',
            source: typeof item.source === 'string' ? item.source : '',
            sourceHandle: typeof item.sourceHandle === 'string' ? item.sourceHandle : '',
            target: typeof item.target === 'string' ? item.target : '',
            targetHandle: typeof item.targetHandle === 'string' ? item.targetHandle : '',
          };
        })
      : [],
  };

  const validation = validateFlowGraph(normalized);
  if (!validation.valid) {
    return {
      ok: false,
      errors: validation.errors,
      warnings: validation.warnings,
    };
  }

  return {
    ok: true,
    graph: normalized,
    errors: [],
    warnings: validation.warnings,
  };
}
