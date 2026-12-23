'use client';

import { useEffect, useState } from 'react';
import { processingEngine } from '../processing/engine';
import { TERMINAL_JOB_STATES, type ProcessingJobRecord, type ProcessingJobState } from '../processing/types';
import { sharedAssetStore } from '../processing/asset-store';
import {
  DEV_STUDIO_TARGET,
  FILE_STUDIO_TARGET,
  FLOW_TARGET,
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  MEDIA_STUDIO_TARGET,
  OCR_STUDIO_TARGET,
  PDF_STUDIO_TARGET,
} from '../handoff/handoff-store';
import { getRegisteredTool } from '../tools/registry';
import { workspaceStore } from '../workspace/workspace-store';

export type ActivityFilter = 'all' | 'running' | 'queued' | 'completed' | 'failed' | 'cancelled';

export interface ActivitySummary {
  total: number;
  running: number;
  queued: number;
  paused: number;
  completed: number;
  failed: number;
  cancelled: number;
  detached: number;
}

export const OPEN_ACTIVITY_EVENT = 'n1:open-activity-drawer';

export function openActivityDrawer(filter?: ActivityFilter): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_ACTIVITY_EVENT, { detail: { filter } }));
}

export function getActivitySummary(jobs: readonly ProcessingJobRecord[]): ActivitySummary {
  const summary: ActivitySummary = {
    total: jobs.length,
    running: 0,
    queued: 0,
    paused: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
    detached: 0,
  };
  for (const job of jobs) {
    if (job.detachedFromOwnerId || job.ownerId === 'detached:activity') {
      summary.detached += 1;
    }
    if (job.state === 'running' || job.state === 'preparing' || job.state === 'cancelling') {
      summary.running += 1;
    } else if (job.state === 'queued') {
      summary.queued += 1;
    } else if (job.state === 'paused') {
      summary.paused += 1;
    } else if (job.state === 'completed') {
      summary.completed += 1;
    } else if (job.state === 'failed' || job.state === 'interrupted') {
      summary.failed += 1;
    } else if (job.state === 'cancelled') {
      summary.cancelled += 1;
    }
  }
  return summary;
}

export function filterActivityJobs(
  jobs: readonly ProcessingJobRecord[],
  filter: ActivityFilter
): ProcessingJobRecord[] {
  const sorted = [...jobs].sort((a, b) => b.createdAt - a.createdAt);
  switch (filter) {
    case 'running':
      return sorted.filter(
        j => j.state === 'running' || j.state === 'preparing' || j.state === 'cancelling' || j.state === 'paused'
      );
    case 'queued':
      return sorted.filter(j => j.state === 'queued');
    case 'completed':
      return sorted.filter(j => j.state === 'completed');
    case 'failed':
      return sorted.filter(j => j.state === 'failed' || j.state === 'interrupted');
    case 'cancelled':
      return sorted.filter(j => j.state === 'cancelled');
    default:
      return sorted;
  }
}

export function getQueuePosition(
  jobs: readonly ProcessingJobRecord[],
  jobId: string
): number | null {
  const queued = jobs
    .filter(j => j.state === 'queued')
    .sort((a, b) => a.createdAt - b.createdAt);
  const idx = queued.findIndex(j => j.id === jobId);
  return idx >= 0 ? idx + 1 : null;
}

export function formatDurationMs(ms: number | undefined | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m ${rem}s`;
}

export function getSafeOperationLabel(job: ProcessingJobRecord): string {
  if (job.operationTitle) return job.operationTitle;
  const tool = job.toolSlug ? getRegisteredTool(job.toolSlug) : undefined;
  return tool?.title ?? job.operationId;
}

export async function downloadJobOutputAsset(job: ProcessingJobRecord): Promise<boolean> {
  if (job.outputAssetIds.length === 0) return false;
  let downloaded = false;
  for (const id of job.outputAssetIds) {
    const meta = sharedAssetStore.getMeta(id);
    const blob = await sharedAssetStore.readBlob(id);
    if (!blob || !meta) continue;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meta.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    downloaded = true;
  }
  return downloaded;
}

export async function inspectJobOutputInLens(job: ProcessingJobRecord) {
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) return { ok: false, message: 'No retained output assets available.' };
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: LENS_INSPECTOR_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInImageStudio(job: ProcessingJobRecord) {
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .filter(m => m.mimeType.startsWith('image/'))
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No retained image output assets available for Image Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: IMAGE_STUDIO_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInPdfStudio(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .filter(m => m.mimeType === 'application/pdf' || m.mimeType.startsWith('image/'))
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No PDF or image assets available for PDF Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: PDF_STUDIO_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInDeveloperStudio(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No retained assets available for Developer Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: DEV_STUDIO_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInFileStudio(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No retained assets available for File Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: FILE_STUDIO_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInOcrStudio(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .filter(m => m.mimeType === 'application/pdf' || m.mimeType.startsWith('image/'))
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No image or PDF outputs available for OCR Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: OCR_STUDIO_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInMediaStudio(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .filter(m => m.mimeType.startsWith('audio/') || m.mimeType.startsWith('video/'))
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No audio or video outputs available for Media Studio.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: MEDIA_STUDIO_TARGET,
    kind: 'file',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export async function openJobOutputInFlow(
  job: ProcessingJobRecord
): Promise<{ ok: boolean; message?: string }> {
  if (!job.outputAssetIds || job.outputAssetIds.length === 0) {
    return { ok: false, message: 'This job has no retained file outputs.' };
  }
  const refs = job.outputAssetIds
    .map(id => sharedAssetStore.getMeta(id))
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .map(m => ({
      id: m.id,
      filename: m.filename,
      mimeType: m.mimeType,
      size: m.size,
      backend: m.backend,
      retention: m.retention,
    }));

  if (refs.length === 0) {
    return { ok: false, message: 'No retained outputs available for N1 Flow.' };
  }
  return await handoffStore.dispatchToTool({
    sourceOwner: 'activity',
    targetSlug: FLOW_TARGET,
    kind: refs.length === 1 ? 'file' : 'files',
    title: getSafeOperationLabel(job),
    assetRefs: refs,
    mode: 'standalone',
  });
}

export function focusJobOriginTool(job: ProcessingJobRecord): {
  type: 'workspace' | 'route' | 'none';
  href?: string;
} {
  const originalOwner = job.detachedFromOwnerId ?? job.ownerId;
  const tabs = workspaceStore.getSnapshot().tabs;
  const matchingTab = tabs.find(t => t.instanceId === originalOwner);
  if (matchingTab) {
    workspaceStore.activateTab(matchingTab.tabId);
    return { type: 'workspace', href: '/workspace' };
  }
  if (job.toolSlug === 'n1-lens') {
    return { type: 'route', href: '/inspect' };
  }
  if (job.operationId.startsWith('studio.image.')) {
    return { type: 'route', href: '/studio/image' };
  }
  if (job.operationId.startsWith('studio.pdf.')) {
    return { type: 'route', href: '/studio/pdf' };
  }
  if (job.operationId.startsWith('studio.dev.')) {
    return { type: 'route', href: '/studio/developer' };
  }
  if (job.operationId.startsWith('studio.file.')) {
    return { type: 'route', href: '/studio/file' };
  }
  if (job.operationId.startsWith('studio.ocr.')) {
    return { type: 'route', href: '/studio/ocr' };
  }
  if (job.operationId.startsWith('studio.media.')) {
    return { type: 'route', href: '/studio/media' };
  }
  if (job.operationId.startsWith('studio.flow.')) {
    return { type: 'route', href: '/flow' };
  }
  if (job.toolSlug && getRegisteredTool(job.toolSlug)) {
    return { type: 'route', href: `/tools/${job.toolSlug}` };
  }
  return { type: 'none' };
}

export interface ActivityNotificationEvent {
  jobId: string;
  state: ProcessingJobState;
  title: string;
  message: string;
  variant: 'success' | 'error' | 'warning';
}

/**
 * Emits deduplicated terminal job transitions strictly when non-trivial jobs finish/fail/cancel.
 */
export function subscribeActivityTransitions(
  onEvent: (event: ActivityNotificationEvent) => void
): () => void {
  const seenTerminal = new Map<string, string>();
  let initialized = false;

  return processingEngine.jobStore.subscribe(jobs => {
    if (!initialized) {
      for (const j of jobs) {
        if (TERMINAL_JOB_STATES.has(j.state)) {
          seenTerminal.set(j.id, `${j.attemptId}:${j.state}`);
        }
      }
      initialized = true;
      return;
    }

    for (const j of jobs) {
      if (!TERMINAL_JOB_STATES.has(j.state)) continue;
      // Avoid noisy notifications for sub-second trivial inline jobs unless detached or failed
      const elapsed = (j.completedAt ?? Date.now()) - (j.startedAt ?? j.createdAt);
      const key = `${j.attemptId}:${j.state}`;
      if (seenTerminal.get(j.id) === key) continue;
      seenTerminal.set(j.id, key);

      if (j.resourceEstimate.resourceClass === 'lightweight' && j.state === 'completed' && !j.detachedFromOwnerId && elapsed < 250) {
        continue;
      }
      // Suppress per-item batch completion toast floods when studio stays mounted in foreground
      if (j.operationId === 'studio.image.process' && j.state === 'completed' && !j.detachedFromOwnerId) {
        continue;
      }
      // Media Studio surfaces a single actionable recovery toast + inline banner in the foreground workbench
      if (j.operationId.startsWith('studio.media.') && !j.detachedFromOwnerId && (j.state === 'failed' || j.state === 'cancelled')) {
        continue;
      }

      const opTitle = getSafeOperationLabel(j);
      if (j.state === 'completed') {
        onEvent({
          jobId: j.id,
          state: j.state,
          title: `${opTitle} completed`,
          message: j.labelSafe || 'Ready in N1 Activity.',
          variant: 'success',
        });
      } else if (j.state === 'failed' || j.state === 'interrupted') {
        onEvent({
          jobId: j.id,
          state: j.state,
          title: `${opTitle} failed`,
          message: j.error?.message || 'Task interrupted safely.',
          variant: 'error',
        });
      } else if (j.state === 'cancelled') {
        onEvent({
          jobId: j.id,
          state: j.state,
          title: `${opTitle} cancelled`,
          message: 'Task stopped and resources cleaned up.',
          variant: 'warning',
        });
      }
    }
  });
}

export function useProcessingJobs(): {
  jobs: ProcessingJobRecord[];
  summary: ActivitySummary;
} {
  const [jobs, setJobs] = useState<ProcessingJobRecord[]>(() =>
    processingEngine.jobStore.getAllJobs()
  );

  useEffect(() => {
    return processingEngine.jobStore.subscribe(list => {
      setJobs([...list]);
    });
  }, []);

  return {
    jobs,
    summary: getActivitySummary(jobs),
  };
}
