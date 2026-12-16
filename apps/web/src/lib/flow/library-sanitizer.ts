import { getFlowOperationDescriptor } from './node-catalog';
import {
  FLOW_STORAGE_LIMITS,
  PRESET_LIBRARY_SCHEMA_VERSION,
  WORKFLOW_LIBRARY_SCHEMA_VERSION,
  type OperationPresetCategory,
  type OperationPresetRecord,
  type SavedWorkflowRecord,
} from './presets-types';
import { FLOW_SCHEMA_VERSION, type FlowGraphDefinition } from './types';
import { parseAndValidateImportedFlow, validateFlowGraph } from './validator';

const FORBIDDEN_EXACT_KEYS = new Set(['blob', 'file', 'files', 'headers', 'header']);
const FORBIDDEN_KEY_PATTERN =
  /(password|passphrase|token|secret|auth|authorization|apikey|api_key|cookie|credential|private.?key|assetref|stagedinputfiles|createdassetids)/i;

function isForbiddenPersistKey(key: string): boolean {
  const lower = key.toLowerCase();
  return FORBIDDEN_EXACT_KEYS.has(lower) || FORBIDDEN_KEY_PATTERN.test(key);
}

function scrubSecretText(val: string): string {
  // Never persist Bearer credentials, PEM private keys, or inline API keys in saved templates
  if (
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(val) ||
    /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/i.test(val)
  ) {
    return '[REDACTED_CREDENTIAL_REMOVED]';
  }
  return val;
}

export function sanitizeConfigForPersistence(
  raw: Record<string, unknown> | undefined,
  depth = 0,
  nodeTypeId?: string
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || depth > 4) return {};
  const desc = depth === 0 && nodeTypeId ? getFlowOperationDescriptor(nodeTypeId) : undefined;
  const allowlist = desc ? new Set(Object.keys(desc.defaultConfig)) : null;

  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (isForbiddenPersistKey(k)) continue;
    if (allowlist && !allowlist.has(k)) continue;
    if (typeof v === 'function' || typeof v === 'symbol' || v === undefined) continue;
    if (typeof v === 'string') {
      clean[k] = scrubSecretText(v);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = v;
    } else if (Array.isArray(v)) {
      clean[k] = v
        .filter(item => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
        .map(item => (typeof item === 'string' ? scrubSecretText(item) : item));
    } else if (typeof v === 'object' && v !== null) {
      clean[k] = sanitizeConfigForPersistence(v as Record<string, unknown>, depth + 1);
    }
  }
  return clean;
}

export function sanitizeGraphForPersistence(graph: FlowGraphDefinition): FlowGraphDefinition {
  return {
    schemaVersion: FLOW_SCHEMA_VERSION,
    id: graph.id,
    name: graph.name,
    failurePolicy:
      graph.failurePolicy === 'skip-failed-branches' ? 'skip-failed-branches' : 'stop-on-error',
    maxConcurrency: Math.max(1, Math.min(2, Math.round(graph.maxConcurrency || 2))),
    nodes: graph.nodes.map(n => ({
      id: n.id,
      typeId: n.typeId,
      label: n.label,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      config: sanitizeConfigForPersistence(n.config, 0, n.typeId),
    })),
    edges: graph.edges.map(e => ({ ...e })),
  };
}

export function exportSavedWorkflowJson(record: SavedWorkflowRecord): string {
  const sanitizedGraph = sanitizeGraphForPersistence(record.graph);
  return JSON.stringify(
    {
      schemaVersion: WORKFLOW_LIBRARY_SCHEMA_VERSION,
      name: record.name,
      description: record.description,
      tags: record.tags,
      collection: record.collection,
      favorite: record.favorite,
      graph: sanitizedGraph,
    },
    null,
    2
  );
}

/**
 * Validates and migrates workflow JSON (`n1.workflow-library.v1`, `n1.flow.v1`, or legacy `version: 0`)
 * cleanly without executing any nodes or keeping sensitive/asset fields.
 */
export function importSavedWorkflowFromJson(rawJson: string): {
  ok: boolean;
  record?: Omit<SavedWorkflowRecord, 'id' | 'createdAt' | 'updatedAt' | 'executionCount'>;
  errors: string[];
} {
  if (!rawJson || new TextEncoder().encode(rawJson).byteLength > FLOW_STORAGE_LIMITS.maxImportBytes) {
    return {
      ok: false,
      errors: [
        `Workflow JSON exceeds safe ${Math.round(FLOW_STORAGE_LIMITS.maxImportBytes / 1024)} KB import limit.`,
      ],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      errors: [`Malformed JSON: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['Workflow JSON must be an object.'] };
  }

  const obj = parsed as Record<string, unknown>;

  // Direct n1.flow.v1 graph OR wrapped n1.workflow-library.v1 OR legacy v0 migration
  let candidateGraphRaw: unknown = obj.graph;
  if (!candidateGraphRaw && (obj.schemaVersion === FLOW_SCHEMA_VERSION || Array.isArray(obj.nodes))) {
    candidateGraphRaw = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: typeof obj.id === 'string' ? obj.id : `flow-${Date.now()}`,
      name: typeof obj.name === 'string' ? obj.name : 'Imported Workflow',
      failurePolicy: obj.failurePolicy,
      maxConcurrency: obj.maxConcurrency,
      nodes: obj.nodes,
      edges: obj.edges,
    };
  } else if (
    obj.schemaVersion &&
    obj.schemaVersion !== WORKFLOW_LIBRARY_SCHEMA_VERSION &&
    obj.schemaVersion !== FLOW_SCHEMA_VERSION &&
    obj.schemaVersion !== 'v0'
  ) {
    return {
      ok: false,
      errors: [`Unsupported workflow schemaVersion "${String(obj.schemaVersion)}".`],
    };
  }

  const validated = parseAndValidateImportedFlow(JSON.stringify(candidateGraphRaw ?? {}));
  if (!validated.ok || !validated.graph) {
    return { ok: false, errors: validated.errors };
  }

  const sanitizedGraph = sanitizeGraphForPersistence(validated.graph);
  const finalCheck = validateFlowGraph(sanitizedGraph);
  if (!finalCheck.valid) {
    return { ok: false, errors: finalCheck.errors };
  }

  const tags = Array.isArray(obj.tags)
    ? obj.tags
        .filter((t): t is string => typeof t === 'string')
        .map(t => t.trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    ok: true,
    errors: [],
    record: {
      schemaVersion: WORKFLOW_LIBRARY_SCHEMA_VERSION,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : sanitizedGraph.name,
      description:
        typeof obj.description === 'string' ? obj.description.trim().slice(0, 400) : '',
      tags,
      collection:
        typeof obj.collection === 'string' && obj.collection.trim()
          ? obj.collection.trim().slice(0, 48)
          : 'General',
      favorite: Boolean(obj.favorite),
      graph: sanitizedGraph,
    },
  };
}

const VALID_PRESET_CATEGORIES: ReadonlySet<OperationPresetCategory> = new Set([
  'image',
  'pdf',
  'file',
  'ocr',
  'media',
]);

export function exportOperationPresetJson(preset: OperationPresetRecord): string {
  return JSON.stringify(
    {
      schemaVersion: PRESET_LIBRARY_SCHEMA_VERSION,
      category: preset.category,
      targetNodeTypeId: preset.targetNodeTypeId,
      name: preset.name,
      description: preset.description,
      favorite: preset.favorite,
      config: sanitizeConfigForPersistence(preset.config, 0, preset.targetNodeTypeId),
    },
    null,
    2
  );
}

export function importOperationPresetFromJson(rawJson: string): {
  ok: boolean;
  preset?: Omit<OperationPresetRecord, 'id' | 'createdAt' | 'updatedAt'>;
  errors: string[];
} {
  if (!rawJson || new TextEncoder().encode(rawJson).byteLength > FLOW_STORAGE_LIMITS.maxImportBytes) {
    return {
      ok: false,
      errors: ['Preset JSON exceeds safe size cap (512 KB).'],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      errors: [`Malformed preset JSON: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['Preset JSON must be an object.'] };
  }

  const obj = parsed as Record<string, unknown>;
  if (
    obj.schemaVersion !== PRESET_LIBRARY_SCHEMA_VERSION &&
    obj.schemaVersion !== 'v0'
  ) {
    return {
      ok: false,
      errors: [`Unsupported preset schemaVersion "${String(obj.schemaVersion)}".`],
    };
  }

  const targetNodeTypeId = typeof obj.targetNodeTypeId === 'string' ? obj.targetNodeTypeId : '';
  const desc = getFlowOperationDescriptor(targetNodeTypeId);
  if (!desc) {
    return {
      ok: false,
      errors: [`Unknown target operation "${targetNodeTypeId}" in imported preset.`],
    };
  }

  const category = obj.category as OperationPresetCategory;
  if (!VALID_PRESET_CATEGORIES.has(category)) {
    return {
      ok: false,
      errors: [`Unsupported preset category "${String(obj.category)}".`],
    };
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) {
    return { ok: false, errors: ['Preset name is required.'] };
  }

  const sanitizedConfig = sanitizeConfigForPersistence(
    (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)
      ? obj.config
      : {}) as Record<string, unknown>,
    0,
    targetNodeTypeId
  );

  // Bounded config safety checks
  if (targetNodeTypeId === 'flow.media.video-transcode' && sanitizedConfig.outputFormat === 'gif') {
    const start = Number(sanitizedConfig.trimStartSec ?? 0);
    const end = Number(sanitizedConfig.trimEndSec ?? 5);
    if (end - start > 12) {
      return { ok: false, errors: ['GIF preset clip duration exceeds 12s limit.'] };
    }
  }

  return {
    ok: true,
    errors: [],
    preset: {
      schemaVersion: PRESET_LIBRARY_SCHEMA_VERSION,
      category,
      targetNodeTypeId,
      name: name.slice(0, 80),
      description:
        typeof obj.description === 'string' ? obj.description.trim().slice(0, 300) : '',
      favorite: Boolean(obj.favorite),
      isBuiltin: false,
      config: sanitizedConfig,
    },
  };
}
