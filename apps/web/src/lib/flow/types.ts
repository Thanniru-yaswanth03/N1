import type { AssetReference } from '../processing/types';
import type { ResourceClass } from '../../types/tool';

export const FLOW_SCHEMA_VERSION = 'n1.flow.v1' as const;
export const FLOW_MAX_CONCURRENCY = 2;

export type FlowPortType =
  | 'files'
  | 'images'
  | 'pdfs'
  | 'audio'
  | 'video'
  | 'text'
  | 'json'
  | 'archive'
  | 'any';

export type FlowNodeCategory =
  | 'io'
  | 'control'
  | 'image'
  | 'pdf'
  | 'developer'
  | 'file'
  | 'ocr'
  | 'media';

export type FlowFailurePolicy = 'stop-on-error' | 'skip-failed-branches';

export type FlowNodeStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface FlowPortDefinition {
  id: string;
  label: string;
  type: FlowPortType;
  required?: boolean;
}

export interface FlowOperationDescriptor {
  typeId: string;
  title: string;
  category: FlowNodeCategory;
  description: string;
  inputs: FlowPortDefinition[];
  outputs: FlowPortDefinition[];
  resourceClass: ResourceClass;
  capabilityNote: string;
  defaultConfig: Record<string, unknown>;
}

export interface FlowNodeDefinition {
  id: string;
  typeId: string;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface FlowEdgeDefinition {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface FlowGraphDefinition {
  schemaVersion: typeof FLOW_SCHEMA_VERSION;
  id: string;
  name: string;
  failurePolicy: FlowFailurePolicy;
  maxConcurrency: number;
  nodes: FlowNodeDefinition[];
  edges: FlowEdgeDefinition[];
}

export interface FlowArtifact {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  assetRef?: AssetReference;
  textValue?: string;
  previewKind: 'binary' | 'image' | 'pdf' | 'text' | 'json' | 'audio' | 'video';
}

export interface FlowNodeRunState {
  nodeId: string;
  status: FlowNodeStatus;
  progress: number;
  message?: string;
  error?: string;
  startedAt?: number;
  completedAt?: number;
  jobId?: string;
  outputs: Record<string, FlowArtifact[]>;
}

export interface FlowExecutionReport {
  runId: string;
  workflowId: string;
  status: 'completed' | 'partial' | 'failed' | 'cancelled';
  failurePolicy: FlowFailurePolicy;
  startedAt: number;
  completedAt?: number;
  nodeStates: Record<string, FlowNodeRunState>;
  finalOutputs: FlowArtifact[];
  validationErrors: string[];
}

export function arePortTypesCompatible(
  sourceType: FlowPortType,
  targetType: FlowPortType
): boolean {
  if (sourceType === 'any' || targetType === 'any') return true;
  if (sourceType === targetType) return true;
  if (
    targetType === 'files' &&
    (sourceType === 'images' ||
      sourceType === 'pdfs' ||
      sourceType === 'audio' ||
      sourceType === 'video' ||
      sourceType === 'archive' ||
      sourceType === 'text' ||
      sourceType === 'json')
  ) {
    return true;
  }
  if (sourceType === 'files') {
    // Generic staged files can feed downstream format-checked nodes which filter or validate at runtime
    return true;
  }
  if (sourceType === 'json' && targetType === 'text') return true;
  if (sourceType === 'text' && targetType === 'json') return true;
  return false;
}
