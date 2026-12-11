import type { ProcessingResourceClass } from '../processing/types';

export type WorkspaceLayoutMode = 'single' | 'split-horizontal' | 'split-vertical';
export type WorkspacePaneSide = 'left' | 'right';
export type WorkspaceOpenMode = 'current-tab' | 'new-tab' | 'split-pane';

export interface WorkspaceTab {
  tabId: string;
  instanceId: string;
  slug: string;
  title: string;
  icon: string;
  resourceClass: ProcessingResourceClass;
  pinned: boolean;
  dirty: boolean;
  pane: WorkspacePaneSide;
  createdAt: number;
  lastActivatedAt: number;
}

export interface ClosedWorkspaceTab {
  slug: string;
  title: string;
  icon: string;
  pinned: boolean;
  closedAt: number;
}

export interface WorkspacePreferences {
  maxTabs: number;
  maxHeavyTabs: number;
  maxWarmLightweightMounts: number;
}

export interface WorkspaceState {
  tabs: WorkspaceTab[];
  closedTabs: ClosedWorkspaceTab[];
  layout: WorkspaceLayoutMode;
  splitRatio: number;
  leftTabId: string | null;
  rightTabId: string | null;
  activePane: WorkspacePaneSide;
  maximizedPane: WorkspacePaneSide | null;
  preferences: WorkspacePreferences;
}

export interface WorkspaceActionResult {
  ok: boolean;
  tab?: WorkspaceTab;
  errorCode?: 'UNKNOWN_TOOL' | 'TAB_LIMIT_REACHED' | 'HEAVY_BUDGET_REACHED' | 'ACTIVE_JOB_RUNNING';
  message?: string;
}

export interface CollectionLaunchSummary {
  opened: number;
  skippedLimit: number;
  skippedHeavy: number;
}
