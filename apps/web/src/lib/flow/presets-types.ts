import type { FlowGraphDefinition } from './types';

export const WORKFLOW_LIBRARY_SCHEMA_VERSION = 'n1.workflow-library.v1' as const;
export const PRESET_LIBRARY_SCHEMA_VERSION = 'n1.preset-library.v1' as const;

export const FLOW_STORAGE_LIMITS = {
  maxSavedWorkflows: 40,
  maxSavedPresets: 60,
  maxImportBytes: 512 * 1024, // 512 KB JSON import cap
} as const;

export type OperationPresetCategory = 'image' | 'pdf' | 'file' | 'ocr' | 'media';

export interface SavedWorkflowRecord {
  id: string;
  schemaVersion: typeof WORKFLOW_LIBRARY_SCHEMA_VERSION;
  name: string;
  description: string;
  tags: string[];
  collection: string;
  favorite: boolean;
  graph: FlowGraphDefinition;
  createdAt: number;
  updatedAt: number;
  lastExecutedAt?: number;
  executionCount: number;
}

export interface OperationPresetRecord {
  id: string;
  schemaVersion: typeof PRESET_LIBRARY_SCHEMA_VERSION;
  category: OperationPresetCategory;
  targetNodeTypeId: string;
  name: string;
  description: string;
  favorite: boolean;
  isBuiltin?: boolean;
  config: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export type WorkflowSortMode = 'updated' | 'recent' | 'name' | 'favorites';

export interface WorkflowQueryOptions {
  search?: string;
  collection?: string;
  favoriteOnly?: boolean;
  sortBy?: WorkflowSortMode;
}
