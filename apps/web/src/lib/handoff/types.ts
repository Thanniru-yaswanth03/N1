import type { AssetReference } from '../processing/types';

export type HandoffKind = 'text' | 'file' | 'files';

export interface HandoffPayload {
  id: string;
  sourceOwner: string;
  destinationOwner: string;
  targetSlug: string;
  kind: HandoffKind;
  title?: string;
  textPayload?: string;
  assetRefs: AssetReference[];
  companionAssetRefs?: AssetReference[];
  meta?: Record<string, string>;
  createdAt: number;
  expiresAt: number;
}

export interface HandoffDispatchResult {
  ok: boolean;
  handoffId?: string;
  targetSlug?: string;
  instanceId?: string;
  errorCode?:
    | 'UNKNOWN_TOOL'
    | 'INCOMPATIBLE_INPUT'
    | 'INVALID_ASSET'
    | 'WORKSPACE_LIMIT';
  message?: string;
}

export interface ResolvedToolHandoff {
  id: string;
  kind: HandoffKind;
  title?: string;
  textPayload?: string;
  files: File[];
  companionFiles: File[];
  assetRefs: AssetReference[];
  meta?: Record<string, string>;
}
