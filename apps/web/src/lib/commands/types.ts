import type { EffectiveGraphicsLevel, GraphicsPreference } from '../graphics/types';
import type { ShellMode } from '../../components/shell/shell-mode';

export type CommandCategory =
  | 'tool'
  | 'pillar'
  | 'workspace'
  | 'dashboard'
  | 'appearance'
  | 'graphics'
  | 'settings'
  | 'admin'
  | 'navigation';

export type CommandExecutionTarget = 'default' | 'current-tab' | 'new-tab' | 'split-pane' | 'standalone';

export type CommandAvailability = 'available' | 'disabled' | 'hidden';

export interface CommandError {
  code:
    | 'UNAVAILABLE'
    | 'UNAUTHORIZED'
    | 'CONFIRMATION_REQUIRED'
    | 'INVALID_INPUT'
    | 'EXECUTION_FAILED';
  message: string;
}

export interface CommandResult {
  ok: boolean;
  message?: string;
  navigatedTo?: string;
  error?: CommandError;
}

export interface CommandContext {
  pathname: string;
  shellMode: ShellMode;
  resolvedTheme: 'dark' | 'light';
  graphicsMode: GraphicsPreference;
  effectiveGraphicsTier: EffectiveGraphicsLevel;
  hasAdminSession: boolean;
  openWorkspaceTabs: number;
  favoriteSlugs: readonly string[];
  recentSlugs: readonly string[];
  recentCommandIds: readonly string[];
  lowMemoryMode: boolean;
  isOnline?: boolean;
}

export interface CommandHandlers {
  navigate: (href: string) => void;
  openToolInWorkspace: (slug: string, target: 'current-tab' | 'new-tab' | 'split-pane') => CommandResult;
  setWorkspaceLayout: (layout: 'single' | 'split-horizontal' | 'split-vertical') => CommandResult;
  reopenClosedTab: () => CommandResult;
  clearWorkspaceTabs: () => CommandResult;
  resetDashboard: () => CommandResult;
  setTheme: (theme: 'dark' | 'light' | 'system') => void;
  toggleTheme: () => void;
  setGraphicsMode: (mode: GraphicsPreference) => void;
  toggleLowMemoryMode: () => boolean;
  clearRecentHistory: () => void;
  clearTemporaryAssets: () => Promise<number>;
  openClipboard: () => void;
  pasteToClipboard: () => Promise<CommandResult>;
  clearClipboard: () => number;
  openActivity: (filter?: 'all' | 'running' | 'failed') => void;
  cancelAllActiveJobs: () => number;
}

export interface CommandDefinition {
  id: string;
  title: string;
  description: string;
  category: CommandCategory;
  aliases: readonly string[];
  keywords: readonly string[];
  shortcut?: string;
  toolSlug?: string;
  href?: string;
  supportsWorkspaceTargets?: boolean;
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
  isNetworkDependent: boolean;
  requiresAdminAuth?: boolean;
  getAvailability?: (ctx: CommandContext) => {
    status: CommandAvailability;
    reason?: string;
  };
  execute: (
    ctx: CommandContext,
    handlers: CommandHandlers,
    target?: CommandExecutionTarget
  ) => Promise<CommandResult> | CommandResult;
}

export interface RankedCommandResult {
  command: CommandDefinition;
  availability: CommandAvailability;
  unavailableReason?: string;
  score: number;
  isFavorite: boolean;
  isRecent: boolean;
}
