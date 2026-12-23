'use client';

import { processingEngine } from '../processing/engine';
import { workspaceStore } from '../workspace/workspace-store';
import { sessionRecoveryManager } from './session-recovery';
import type {
  RecoverableFlowDraftSnapshot,
  RecoverableImageRecipeSnapshot,
  RecoverablePdfStateSnapshot,
} from './types';

let imageRecipeDraft: RecoverableImageRecipeSnapshot | undefined;
let pdfStateDraft: RecoverablePdfStateSnapshot | undefined;
let flowDraftState: RecoverableFlowDraftSnapshot | undefined;
let debounceTimer: number | null = null;
let latestRoute = '/workspace';
let sessionTouchedInWindow = false;
let otherWindowActiveUntil = 0;

const RECOVERY_SNOOZE_KEY = 'n1_recovery_snoozed_v1';
const WINDOW_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `win_${Math.random().toString(36).slice(2, 10)}`;

export function isRecoveryPromptSnoozed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(RECOVERY_SNOOZE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRecoveryPromptSnoozed(snoozed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (snoozed) {
      window.sessionStorage.setItem(RECOVERY_SNOOZE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(RECOVERY_SNOOZE_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function markRecoverySessionTouched(): void {
  sessionTouchedInWindow = true;
}

export function announceActiveWorkspaceWindow(tabCount: number): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' || tabCount <= 0) return;
  try {
    const ch = new BroadcastChannel('n1_recovery_presence_v1');
    ch.postMessage({ type: 'workspace-active', windowId: WINDOW_ID, tabCount, at: Date.now() });
    ch.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function subscribeCrossWindowWorkspacePresence(): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel('n1_recovery_presence_v1');
    ch.onmessage = ev => {
      const data = ev.data as { type?: string; windowId?: string; tabCount?: number; at?: number } | null;
      if (data?.type === 'workspace-active' && data.windowId !== WINDOW_ID && (data.tabCount ?? 0) > 0) {
        otherWindowActiveUntil = Date.now() + 15_000;
      }
    };
    return () => ch.close();
  } catch {
    return () => {};
  }
}

export function setRecoveryRoute(route: string): void {
  if (route.startsWith('/')) {
    latestRoute = route;
  }
}

export function publishImageRecipeRecovery(recipe: RecoverableImageRecipeSnapshot | undefined): void {
  imageRecipeDraft = recipe;
  sessionTouchedInWindow = true;
  scheduleRecoveryPersist();
}

export function publishPdfStateRecovery(pdf: RecoverablePdfStateSnapshot | undefined): void {
  pdfStateDraft = pdf;
  sessionTouchedInWindow = true;
  scheduleRecoveryPersist();
}

export function publishFlowDraftRecovery(flow: RecoverableFlowDraftSnapshot | undefined): void {
  flowDraftState = flow;
  sessionTouchedInWindow = true;
  scheduleRecoveryPersist();
}

export function getStudioRecoveryDrafts(): {
  imageRecipe?: RecoverableImageRecipeSnapshot;
  pdfState?: RecoverablePdfStateSnapshot;
  flowDraft?: RecoverableFlowDraftSnapshot;
} {
  return {
    imageRecipe: imageRecipeDraft,
    pdfState: pdfStateDraft,
    flowDraft: flowDraftState,
  };
}

export async function flushSessionRecoverySnapshot(options?: {
  clearWhenEmpty?: boolean;
}): Promise<void> {
  if (debounceTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const prefs = sessionRecoveryManager.getPreferences();
  if (!prefs.enabled) return;

  const wsSnap = workspaceStore.exportRecoverableSnapshot(prefs.persistPrivateDrafts);
  const hasStudioDraft = Boolean(imageRecipeDraft || pdfStateDraft || flowDraftState);
  const jobs = processingEngine.jobStore.getAllJobs();
  const hasPendingJobs = jobs.some(
    j => j.state === 'running' || j.state === 'queued' || j.state === 'interrupted'
  );

  if (wsSnap.tabs.length === 0 && !hasStudioDraft && !hasPendingJobs) {
    // Only clear stored recovery when THIS window actually touched/closed its own open workspace;
    // never overwrite an open session in another browser window when switching tabs.
    const otherActive = Date.now() < otherWindowActiveUntil;
    if ((options?.clearWhenEmpty || sessionTouchedInWindow) && !otherActive) {
      await sessionRecoveryManager.clearSnapshot();
    }
    return;
  }

  // Opening/updating real work clears any earlier "Later" snooze
  if (wsSnap.tabs.length > 0) {
    setRecoveryPromptSnoozed(false);
    announceActiveWorkspaceWindow(wsSnap.tabs.length);
  }

  await sessionRecoveryManager.saveSnapshot({
    lastRoute: latestRoute,
    workspace: wsSnap,
    studios: getStudioRecoveryDrafts(),
    jobs: hasPendingJobs ? jobs : [],
  });
}

export function scheduleRecoveryPersist(): void {
  if (typeof window === 'undefined') return;
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void flushSessionRecoverySnapshot();
  }, 600);
}
