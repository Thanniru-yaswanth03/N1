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

export function setRecoveryRoute(route: string): void {
  if (route.startsWith('/')) {
    latestRoute = route;
  }
}

export function publishImageRecipeRecovery(recipe: RecoverableImageRecipeSnapshot | undefined): void {
  imageRecipeDraft = recipe;
  scheduleRecoveryPersist();
}

export function publishPdfStateRecovery(pdf: RecoverablePdfStateSnapshot | undefined): void {
  pdfStateDraft = pdf;
  scheduleRecoveryPersist();
}

export function publishFlowDraftRecovery(flow: RecoverableFlowDraftSnapshot | undefined): void {
  flowDraftState = flow;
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

export async function flushSessionRecoverySnapshot(): Promise<void> {
  if (debounceTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const prefs = sessionRecoveryManager.getPreferences();
  if (!prefs.enabled) return;

  const wsSnap = workspaceStore.exportRecoverableSnapshot(prefs.persistPrivateDrafts);
  const hasStudioDraft = Boolean(imageRecipeDraft || pdfStateDraft || flowDraftState);
  const jobs = processingEngine.jobStore.getAllJobs();
  if (wsSnap.tabs.length === 0 && !hasStudioDraft && jobs.length === 0) {
    return;
  }

  await sessionRecoveryManager.saveSnapshot({
    lastRoute: latestRoute,
    workspace: wsSnap,
    studios: getStudioRecoveryDrafts(),
    jobs,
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
