import type { AssetReference } from '../processing/types';

export type ClipboardItemType =
  | 'text'
  | 'code'
  | 'json'
  | 'url'
  | 'image'
  | 'file'
  | 'checksum'
  | 'metadata';

export type ClipboardSource =
  | 'system-clipboard'
  | 'manual-paste'
  | 'n1-lens'
  | 'tool-output'
  | 'n1-activity'
  | 'file-upload';

export type ClipboardRetentionPolicy = 'session-ephemeral' | 'session-pinned';

export interface ClipboardSensitivity {
  isSensitive: boolean;
  reasons: string[];
  /** Indicates user manually flagged or confirmed sensitive state */
  userControlled: boolean;
  /** Note emphasizing heuristic detection is best-effort only */
  heuristicOnly: true;
}

export interface ClipboardAssetReference extends AssetReference {
  width?: number;
  height?: number;
  hasGpsMetadata?: boolean;
}

export interface ClipboardItem {
  id: string;
  type: ClipboardItemType;
  title: string;
  source: ClipboardSource;
  sourceLabel?: string;
  ownerId: string;
  createdAt: number;
  expiresAt: number | null;
  retention: ClipboardRetentionPolicy;
  sizeBytes: number;
  textContent?: string;
  assetRef?: ClipboardAssetReference;
  sensitivity: ClipboardSensitivity;
}

export type ClipboardImportResult =
  | {
      ok: true;
      addedCount: number;
      items: ClipboardItem[];
    }
  | {
      ok: false;
      errorCode: 'PERMISSION_DENIED' | 'UNSUPPORTED' | 'EMPTY' | 'CAPACITY_LIMIT';
      message: string;
      requiresManualPaste?: boolean;
    };

export interface ClipboardActionResult {
  ok: boolean;
  message?: string;
}
