import type { WorkspaceLayoutMode, WorkspacePaneSide, WorkspaceTab } from '../workspace/types';

export const RECOVERY_SCHEMA_VERSION = 1;
export const RECOVERY_PREFS_STORAGE_KEY = 'n1_recovery_prefs_v1';
export const RECOVERY_DB_NAME = 'n1_session_recovery_v1';
export const RECOVERY_STORE_NAME = 'snapshots';
export const RECOVERY_RECORD_KEY = 'latest';
export const MAX_SNAPSHOT_BYTES = 1_500_000;
export const MAX_RECOVERABLE_JOBS = 15;

export interface RecoveryPreferences {
  version: 1;
  enabled: boolean;
  persistPrivateDrafts: boolean;
  retainLocalAssets: boolean;
  retentionHours: number;
}

export const DEFAULT_RECOVERY_PREFERENCES: RecoveryPreferences = {
  version: 1,
  enabled: true,
  persistPrivateDrafts: false,
  retainLocalAssets: false,
  retentionHours: 24,
};

export interface RecoverableTabSnapshot {
  tab: WorkspaceTab;
  toolConfigState: Record<string, unknown>;
}

export interface RecoverableImageRecipeSnapshot {
  updatedAt: number;
  sourceName?: string;
  targetFormat?: string;
  quality?: number;
  width?: number;
  height?: number;
  rotateDeg?: number;
  stripMetadata?: boolean;
  filterPreset?: string;
}

export interface RecoverablePdfStateSnapshot {
  updatedAt: number;
  mode?: string;
  fileNames?: string[];
  pageOrder?: number[];
  rotations?: Record<number, number>;
}

export interface RecoverableFlowDraftSnapshot {
  updatedAt: number;
  workflowId?: string;
  title?: string;
  nodeCount: number;
  edgeCount: number;
  serializedGraph?: string;
}

export interface RecoverableAssetRef {
  assetId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface RecoverableJobEntry {
  jobId: string;
  operationId: string;
  operationTitle: string;
  toolSlug?: string;
  state: 'interrupted' | 'completed' | 'failed' | 'cancelled';
  wasNetworkAction: boolean;
  resumable: boolean;
  progress: number;
  labelSafe?: string;
}

export interface SessionRecoverySnapshot {
  version: typeof RECOVERY_SCHEMA_VERSION;
  savedAt: number;
  expiresAt: number;
  includesPrivateDrafts: boolean;
  includesRetainedAssets: boolean;
  lastRoute: string;
  workspace: {
    layout: WorkspaceLayoutMode;
    splitRatio: number;
    leftTabId: string | null;
    rightTabId: string | null;
    activePane: WorkspacePaneSide;
    maximizedPane: WorkspacePaneSide | null;
    tabs: RecoverableTabSnapshot[];
  };
  studios: {
    imageRecipe?: RecoverableImageRecipeSnapshot;
    pdfState?: RecoverablePdfStateSnapshot;
    flowDraft?: RecoverableFlowDraftSnapshot;
  };
  retainedAssets: RecoverableAssetRef[];
  jobs: RecoverableJobEntry[];
}

export type RecoveryLoadResult =
  | { status: 'empty' }
  | { status: 'expired'; expiredAt: number }
  | { status: 'corrupt'; reason: string }
  | { status: 'ok'; snapshot: SessionRecoverySnapshot; missingAssets: RecoverableAssetRef[] };
