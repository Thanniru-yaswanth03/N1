'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { useToast } from '../../hooks/use-toast';
import { processingEngine } from '../../lib/processing/engine';
import type { ProcessingDiagnosticsSnapshot, ProcessingJobRecord } from '../../lib/processing/types';
import {
  downloadJobOutputAsset,
  filterActivityJobs,
  focusJobOriginTool,
  formatDurationMs,
  getQueuePosition,
  getSafeOperationLabel,
  inspectJobOutputInLens,
  openJobOutputInDeveloperStudio,
  openJobOutputInFileStudio,
  openJobOutputInFlow,
  openJobOutputInImageStudio,
  openJobOutputInMediaStudio,
  openJobOutputInOcrStudio,
  openJobOutputInPdfStudio,
  useProcessingJobs,
  type ActivityFilter,
} from '../../lib/activity/activity-manager';
import { clipboardStore } from '../../lib/clipboard/clipboard-store';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { cn, formatBytes } from '../../lib/utils';

const STATE_STYLES: Record<string, string> = {
  queued: 'border-n1-border bg-n1-surface text-n1-text-muted',
  preparing: 'border-n1-info-border bg-n1-info-soft text-n1-info-text',
  running: 'border-n1-accent-border bg-n1-accent-soft text-n1-accent-text',
  paused: 'border-n1-warning-border bg-n1-warning-soft text-n1-warning-text',
  cancelling: 'border-n1-warning-border bg-n1-warning-soft text-n1-warning-text',
  completed: 'border-n1-success-border bg-n1-success-soft text-n1-success-text',
  failed: 'border-n1-error-border bg-n1-error-soft text-n1-error-text',
  cancelled: 'border-n1-border bg-n1-surface-recessed text-n1-text-muted',
  interrupted: 'border-n1-error-border bg-n1-error-soft text-n1-error-text',
};

export function ActivityDrawer({
  onClose,
  initialFilter = 'all',
}: {
  onClose: () => void;
  initialFilter?: ActivityFilter;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { jobs, summary } = useProcessingJobs();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const [filter, setFilter] = useState<ActivityFilter>(initialFilter);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [diagnostics, setDiagnostics] = useState<ProcessingDiagnosticsSnapshot>(() =>
    processingEngine.getDiagnosticsSnapshot()
  );

  useEffect(() => {
    return processingEngine.subscribeDiagnostics(setDiagnostics);
  }, []);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [onClose]);

  const visibleJobs = useMemo(() => filterActivityJobs(jobs, filter), [jobs, filter]);

  const handleSendOutputToClipboard = async (job: ProcessingJobRecord) => {
    let added = 0;
    for (const id of job.outputAssetIds) {
      const meta = sharedAssetStore.getMeta(id);
      if (!meta) continue;
      const res = await clipboardStore.addAssetItem({
        assetRef: {
          id: meta.id,
          filename: meta.filename,
          mimeType: meta.mimeType,
          size: meta.size,
          backend: meta.backend,
          retention: meta.retention,
        },
        source: 'n1-activity',
        sourceLabel: getSafeOperationLabel(job),
      });
      if (res.ok) added += 1;
    }
    toast({
      variant: added > 0 ? 'success' : 'warning',
      title: added > 0 ? `Sent ${added} output(s) to N1 Clipboard` : 'No retained outputs found',
    });
  };

  return (
    <div
      className="fixed inset-0 z-modal flex justify-end sm:items-stretch items-end bg-black/55 backdrop-blur-[2px]"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="N1 Activity Background Task Manager"
        data-testid="n1-activity-drawer"
        className="w-full sm:max-w-lg max-h-[90dvh] sm:max-h-none sm:h-full bg-n1-surface border-t sm:border-t-0 sm:border-l border-n1-border rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-n1-border bg-n1-surface-raised flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-sm font-bold text-n1-text-primary flex items-center gap-2">
              <span>N1 Activity Console</span>
              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border">
                {summary.running} running
              </span>
            </h2>
            <p className="text-[11px] text-n1-text-muted">
              Authoritative ProcessingJobStore telemetry • Low-Memory: {diagnostics.preferences.lowMemoryMode ? 'ON' : 'OFF'}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close N1 Activity"
            className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center justify-center cursor-pointer focus-ring"
          >
            ✕
          </button>
        </div>

        {/* Summary & Filters */}
        <div className="p-3.5 border-b border-n1-border-subtle space-y-2.5 shrink-0">
          <div className="grid grid-cols-5 gap-1.5 text-center text-[11px] font-mono">
            {[
              ['running', 'Running', summary.running + summary.paused],
              ['queued', 'Queued', summary.queued],
              ['completed', 'Done', summary.completed],
              ['failed', 'Failed', summary.failed],
              ['cancelled', 'Stop', summary.cancelled],
            ].map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(filter === id ? 'all' : (id as ActivityFilter))}
                className={cn(
                  'p-2 rounded-lg border transition-colors cursor-pointer',
                  filter === id
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                    : 'border-n1-border-subtle bg-n1-surface-recessed text-n1-text-secondary hover:text-n1-text-primary'
                )}
              >
                <div className="text-sm font-bold">{count}</div>
                <div className="text-[10px]">{label}</div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-n1-text-muted">
            <span>
              Assets: {diagnostics.temporaryAssetCount} temp ({formatBytes(diagnostics.estimatedAssetBytes)}) • URLs: {diagnostics.lifecycle.activeUrls}
            </span>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="text-n1-accent-text hover:underline cursor-pointer"
            >
              Show All ({summary.total})
            </button>
          </div>
        </div>

        {/* Honest Background Boundary Notice */}
        <div className="mx-3.5 mt-3 p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed text-[11px] text-n1-text-muted shrink-0">
          Tasks continue across routes in this open window. If interrupted by reload or tab close, Session Recovery marks jobs as interrupted (never auto-retrying Drops or uploads) so local jobs can be explicitly restarted.
        </div>

        {/* Job List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5" aria-live="polite">
          {visibleJobs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-n1-text-primary">
                No {filter === 'all' ? '' : `${filter} `}processing jobs
              </p>
              <p className="text-xs text-n1-text-muted max-w-xs mx-auto">
                Image conversions, streaming SHA-256 hashes, ZIP exports, and N1 Lens file inspections appear here live.
              </p>
            </div>
          ) : (
            visibleJobs.map(job => {
              const isActive =
                job.state === 'running' ||
                job.state === 'preparing' ||
                job.state === 'cancelling' ||
                job.state === 'paused' ||
                job.state === 'queued';
              const isExpanded = Boolean(expandedIds[job.id]);
              const queuePos = job.state === 'queued' ? getQueuePosition(jobs, job.id) : null;
              const elapsedMs = job.startedAt
                ? (job.completedAt ?? Date.now()) - job.startedAt
                : Date.now() - job.createdAt;
              const isDetached = Boolean(job.detachedFromOwnerId || job.ownerId === 'detached:activity');

              return (
                <div
                  key={job.id}
                  className="p-3 rounded-xl border border-n1-border bg-n1-surface-recessed space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-n1-text-primary truncate">
                        {getSafeOperationLabel(job)}
                      </div>
                      <div className="text-[11px] font-mono text-n1-text-muted truncate">
                        {job.labelSafe || job.operationId}
                        {isDetached ? ' • Detached' : ''}
                        {queuePos !== null ? ` • Queue #${queuePos}` : ''}
                      </div>
                    </div>

                    <span
                      className={cn(
                        'text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0',
                        STATE_STYLES[job.state] ?? STATE_STYLES.queued
                      )}
                    >
                      {job.state}
                    </span>
                  </div>

                  {isActive && (
                    <div className="space-y-1">
                      <ProgressBar
                        value={job.progress}
                        label={
                          job.stageLabel
                            ? `${job.stageLabel}${
                                typeof job.completedUnits === 'number' && typeof job.totalUnits === 'number'
                                  ? ` • ${job.completedUnits.toLocaleString()} / ${job.totalUnits.toLocaleString()}`
                                  : ''
                              }`
                            : undefined
                        }
                      />
                      <div className="flex items-center justify-between text-[10px] font-mono text-n1-text-muted">
                        <span>Elapsed: {formatDurationMs(elapsedMs)}</span>
                        {typeof job.estimatedRemainingMs === 'number' && job.estimatedRemainingMs > 0 && (
                          <span>Est. remaining: ~{formatDurationMs(job.estimatedRemainingMs)}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {job.error && (
                    <div className="p-2 rounded-lg border border-n1-error-border bg-n1-error-soft text-[11px] text-n1-error-text space-y-0.5">
                      <div className="font-semibold">{job.error.message}</div>
                      {job.error.hint && <div className="opacity-90">{job.error.hint}</div>}
                    </div>
                  )}

                  {/* Job Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {(job.state === 'queued' || job.state === 'running' || job.state === 'paused') && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => processingEngine.cancelJob(job.id, 'Cancelled from N1 Activity')}
                      >
                        Cancel
                      </Button>
                    )}

                    {job.supportsPause && (job.state === 'running' || job.state === 'queued') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => processingEngine.pauseJob(job.id)}
                      >
                        Pause
                      </Button>
                    )}

                    {job.supportsPause && job.state === 'paused' && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => processingEngine.resumeJob(job.id)}
                      >
                        Resume
                      </Button>
                    )}

                    {(job.state === 'failed' || job.state === 'interrupted') &&
                      job.supportsRetry !== false && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            const retried = processingEngine.retryJob(job.id);
                            if (!retried) {
                              toast({
                                variant: 'warning',
                                title: 'Retry unavailable',
                                description: 'Original task inputs were already released.',
                              });
                            }
                          }}
                        >
                          Retry
                        </Button>
                      )}

                    {job.state === 'completed' && job.outputAssetIds.length > 0 && (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void downloadJobOutputAsset(job)}
                        >
                          Download
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleSendOutputToClipboard(job)}
                        >
                          + Shelf
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void inspectJobOutputInLens(job).then(res => {
                              if (res.ok) {
                                onClose();
                                router.push('/inspect');
                              }
                            })
                          }
                        >
                          Inspect Output
                        </Button>
                        {job.outputAssetIds.some(id =>
                          sharedAssetStore.getMeta(id)?.mimeType?.startsWith('image/')
                        ) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void openJobOutputInImageStudio(job).then(res => {
                                if (res.ok) {
                                  onClose();
                                  router.push('/studio/image');
                                }
                              })
                            }
                          >
                            Image Studio
                          </Button>
                        )}
                        {job.outputAssetIds.some(id => {
                          const mime = sharedAssetStore.getMeta(id)?.mimeType;
                          return mime?.startsWith('audio/') || mime?.startsWith('video/');
                        }) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void openJobOutputInMediaStudio(job).then(res => {
                                if (res.ok) {
                                  onClose();
                                  router.push('/studio/media');
                                }
                              })
                            }
                          >
                            Media Studio
                          </Button>
                        )}
                        {job.outputAssetIds.some(id => {
                          const mime = sharedAssetStore.getMeta(id)?.mimeType;
                          return mime === 'application/pdf' || mime?.startsWith('image/');
                        }) && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void openJobOutputInPdfStudio(job).then(res => {
                                  if (res.ok) {
                                    onClose();
                                    router.push('/studio/pdf');
                                  }
                                })
                              }
                            >
                              PDF Studio
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void openJobOutputInOcrStudio(job).then(res => {
                                  if (res.ok) {
                                    onClose();
                                    router.push('/studio/ocr');
                                  }
                                })
                              }
                            >
                              OCR Studio
                            </Button>
                          </>
                        )}
                        {job.outputAssetIds.some(id => {
                          const meta = sharedAssetStore.getMeta(id);
                          const mime = meta?.mimeType || '';
                          const name = (meta?.filename || '').toLowerCase();
                          return (
                            mime.startsWith('text/') ||
                            mime.includes('json') ||
                            name.endsWith('.sqlite') ||
                            name.endsWith('.db') ||
                            name.endsWith('.csv')
                          );
                        }) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void openJobOutputInDeveloperStudio(job).then(res => {
                                if (res.ok) {
                                  onClose();
                                  router.push('/studio/developer');
                                }
                              })
                            }
                          >
                            Dev Studio
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void openJobOutputInFileStudio(job).then(res => {
                              if (res.ok) {
                                onClose();
                                router.push('/studio/file');
                              }
                            })
                          }
                        >
                          File Studio
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void openJobOutputInFlow(job).then(res => {
                              if (res.ok) {
                                onClose();
                                router.push('/flow');
                              }
                            })
                          }
                        >
                          N1 Flow
                        </Button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const target = focusJobOriginTool(job);
                        if (target.href) {
                          onClose();
                          router.push(target.href);
                        }
                      }}
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                    >
                      Open Origin
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds(prev => ({ ...prev, [job.id]: !prev[job.id] }))
                      }
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-muted hover:text-n1-text-primary cursor-pointer"
                    >
                      {isExpanded ? 'Hide Details' : 'Details'}
                    </button>

                    {(job.state === 'completed' ||
                      job.state === 'failed' ||
                      job.state === 'cancelled' ||
                      job.state === 'interrupted') && (
                      <button
                        type="button"
                        onClick={() => processingEngine.dismissJob(job.id)}
                        className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-muted hover:text-n1-error-text cursor-pointer"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="p-2.5 rounded-lg bg-n1-surface border border-n1-border-subtle text-[10px] font-mono text-n1-text-muted space-y-1">
                      <div>Job ID: {job.id}</div>
                      <div>Attempt ID: {job.attemptId} (retries: {job.retryCount})</div>
                      <div>Resource Class: {job.resourceEstimate.resourceClass}</div>
                      <div>Owner: {job.ownerId}</div>
                      <div>Duration: {formatDurationMs(elapsedMs)}</div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-4 py-3 border-t border-n1-border bg-n1-surface-raised flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <Button
            variant="secondary"
            size="sm"
            disabled={diagnostics.temporaryAssetCount === 0}
            onClick={() => void processingEngine.clearInactiveTemporaryAssets()}
          >
            Clean Temp Assets
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={summary.completed + summary.failed + summary.cancelled === 0}
            onClick={() => processingEngine.clearCompletedJobs()}
          >
            Clear Finished History
          </Button>
        </div>
      </div>
    </div>
  );
}
