'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card } from '../ui';
import { useToast } from '../../hooks/use-toast';
import {
  offlinePwaManager,
  useOfflinePwaState,
  type OfflinePackId,
} from '../../lib/pwa/offline-manager';
import {
  sessionRecoveryManager,
  useRecoveryPreferences,
} from '../../lib/recovery/session-recovery';
import {
  clearAllEligibleLocalData,
  clearStorageBucket,
  runStorageAudit,
  type FullStorageAudit,
  type StorageBucketReport,
} from '../../lib/privacy/storage-audit';

function formatBytesDisplay(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'Unavailable';
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

export function PrivacyCenterWorkbench() {
  const { toast } = useToast();
  const pwa = useOfflinePwaState();
  const [recoveryPrefs, updateRecoveryPrefs] = useRecoveryPreferences();

  const [audit, setAudit] = useState<FullStorageAudit | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [confirmBucket, setConfirmBucket] = useState<StorageBucketReport['id'] | 'all' | null>(null);
  const [busyBucket, setBusyBucket] = useState<string | null>(null);
  const [recoveryMeta, setRecoveryMeta] = useState<{ savedAt: number | null; tabCount: number; bytes: number }>({
    savedAt: null,
    tabCount: 0,
    bytes: 0,
  });

  const refreshAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const [nextAudit, recStats] = await Promise.all([
        runStorageAudit(),
        sessionRecoveryManager.measureBytes(),
      ]);
      setAudit(nextAudit);
      setRecoveryMeta(recStats);
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    void refreshAudit();
  }, [refreshAudit]);

  const handleInstallApp = async () => {
    const res = await offlinePwaManager.promptInstall();
    if (res === 'accepted') {
      toast({ variant: 'success', title: 'N1 installed as standalone app' });
    } else if (res === 'dismissed') {
      toast({ variant: 'info', title: 'Installation prompt dismissed' });
    } else {
      toast({
        variant: 'info',
        title: 'Install guidance',
        description: 'Use your browser menu -> Install App / Add to Home Screen.',
      });
    }
  };

  const handleApplySwUpdate = async () => {
    const ok = await offlinePwaManager.applyUpdateSafely();
    if (ok) {
      toast({
        variant: 'success',
        title: 'Service Worker updated',
        description: 'Reloading to activate the latest cached assets.',
      });
      window.location.reload();
    }
  };

  const handleTogglePack = async (packId: OfflinePackId, installed: boolean) => {
    if (installed) {
      await offlinePwaManager.removePack(packId);
      toast({ variant: 'info', title: 'Offline resource pack removed' });
    } else {
      const ok = await offlinePwaManager.downloadPack(packId);
      if (ok) {
        toast({ variant: 'success', title: 'Offline resource pack ready' });
      } else {
        toast({
          variant: 'error',
          title: 'Download failed',
          description: 'Verify network connection and available browser quota.',
        });
      }
    }
    await refreshAudit();
  };

  const executeBucketClear = async (target: StorageBucketReport['id'] | 'all') => {
    setBusyBucket(target);
    try {
      if (target === 'all') {
        const res = await clearAllEligibleLocalData();
        toast({
          variant: res.protectedSkipped > 0 ? 'warning' : 'success',
          title: 'Local data cleanup complete',
          description:
            res.protectedSkipped > 0
              ? `${res.protectedSkipped} active job/clipboard asset(s) remain protected.`
              : 'All eligible caches, temporary assets, snapshots, and preferences cleared.',
        });
      } else {
        const res = await clearStorageBucket(target);
        toast({
          variant: res.protectedSkipped > 0 ? 'warning' : 'success',
          title: 'Storage cleared',
          description:
            res.note ?? `Cleared ${res.cleared} item(s).`,
        });
      }
    } finally {
      setConfirmBucket(null);
      setBusyBucket(null);
      await refreshAudit();
    }
  };

  const readinessMatrix = offlinePwaManager.getOfflineReadinessMatrix();
  const usagePct =
    audit?.quota.supported &&
    audit.quota.usageBytes !== null &&
    audit.quota.quotaBytes !== null &&
    audit.quota.quotaBytes > 0
      ? Math.min(100, Math.round((audit.quota.usageBytes / audit.quota.quotaBytes) * 1000) / 10)
      : null;

  return (
    <div className="space-y-8" data-testid="privacy-center-workbench">
      {/* Live App Status, Installability & Browser Quota */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card variant="raised" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
                  Offline PWA &amp; App Status
                </h2>
                <Badge variant={pwa.isOnline ? 'success' : 'warning'} dot>
                  {pwa.isOnline ? 'Online' : 'Offline Mode'}
                </Badge>
                {pwa.isStandalone && <Badge variant="primary">Standalone App</Badge>}
              </div>
              <p className="text-xs text-n1-text-secondary">
                Service Worker:{' '}
                <span className="font-mono text-n1-text-primary">
                  {pwa.swState}
                  {pwa.swVersion ? ` (${pwa.swVersion})` : ''}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {pwa.canPromptInstall && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleInstallApp()}
                  data-testid="privacy-install-app-btn"
                >
                  Install N1 App
                </Button>
              )}
              {pwa.updateAvailable && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleApplySwUpdate()}
                  data-testid="privacy-apply-update-btn"
                >
                  Update Available → Reload
                </Button>
              )}
            </div>
          </div>

          {pwa.isIosSafari && (
            <div className="rounded-lg border border-n1-accent-border bg-n1-accent-soft px-3.5 py-2.5 text-xs text-n1-text-secondary">
              <strong className="text-n1-text-primary">iPhone / iPad Safari Installation:</strong> Tap the{' '}
              <span className="font-semibold text-n1-text-primary">Share</span> button in Safari&apos;s toolbar and choose{' '}
              <span className="font-semibold text-n1-text-primary">Add to Home Screen</span> for standalone offline access.
            </div>
          )}

          {pwa.swError && (
            <div className="rounded-lg border border-n1-danger/40 bg-n1-danger/10 px-3 py-2 text-xs text-n1-danger-text">
              Service worker notice: {pwa.swError}
            </div>
          )}

          <p className="text-xs text-n1-text-muted leading-relaxed">
            Security rule: N1&apos;s Service Worker caches public shell HTML, fonts, static chunks, and optional offline worker packs only. It{' '}
            <strong className="text-n1-text-primary">never</strong> caches <code className="font-mono">/api/*</code>,{' '}
            <code className="font-mono">/ws/*</code>, Drops (<code className="font-mono">/d/*</code>),{' '}
            <code className="font-mono">/pair</code> sessions, or authenticated requests.
          </p>
        </Card>

        <Card variant="raised" className="p-5 sm:p-6 space-y-4" data-testid="privacy-storage-summary">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
                Browser Storage Estimate
              </h2>
              <p className="text-xs text-n1-text-secondary">
                Reported directly by <code className="font-mono">navigator.storage.estimate()</code> (no fabricated figures).
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refreshAudit()}
              disabled={loadingAudit}
            >
              {loadingAudit ? 'Measuring…' : 'Refresh'}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-n1-border bg-n1-surface-recessed px-3 py-2.5">
              <div className="text-[11px] text-n1-text-muted">Origin Usage</div>
              <div className="text-base font-bold font-mono text-n1-text-primary mt-0.5">
                {audit ? formatBytesDisplay(audit.quota.usageBytes) : 'Measuring…'}
              </div>
            </div>
            <div className="rounded-lg border border-n1-border bg-n1-surface-recessed px-3 py-2.5">
              <div className="text-[11px] text-n1-text-muted">Origin Quota</div>
              <div className="text-base font-bold font-mono text-n1-text-primary mt-0.5">
                {audit ? formatBytesDisplay(audit.quota.quotaBytes) : 'Measuring…'}
              </div>
            </div>
          </div>

          {usagePct !== null && (
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-n1-surface-recessed overflow-hidden">
                <div
                  className="h-full bg-n1-accent transition-all"
                  style={{ width: `${Math.max(usagePct, 1)}%` }}
                />
              </div>
              <div className="text-[11px] font-mono text-n1-text-muted">
                {usagePct}% of estimated origin quota in use
              </div>
            </div>
          )}

          <p className="text-[11px] text-n1-text-muted leading-relaxed">
            Private/Incognito sessions typically expose lower temporary quotas and automatically evict local data when closed. Clearing data removes browser references immediately; underlying OS/SSD forensic erasure cannot be performed by web applications.
          </p>
        </Card>
      </div>

      {/* Granular Storage Breakdown */}
      <Card variant="raised" className="p-5 sm:p-6 space-y-4" data-testid="privacy-storage-breakdown">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
              Local Storage Breakdown &amp; Granular Controls
            </h2>
            <p className="text-xs text-n1-text-secondary">
              Inspect exact local buckets and clear individual categories. Assets owned by active jobs or clipboard items stay protected.
            </p>
          </div>
          {confirmBucket === 'all' ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-n1-danger-text">Confirm full local reset?</span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void executeBucketClear('all')}
                disabled={busyBucket !== null}
              >
                Confirm Reset
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmBucket(null)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmBucket('all')}
              data-testid="privacy-clear-all-btn"
            >
              Reset Eligible Local Data
            </Button>
          )}
        </div>

        <div className="divide-y divide-n1-border-subtle border border-n1-border rounded-xl overflow-hidden bg-n1-surface">
          {(audit?.buckets ?? []).map(bucket => (
            <div
              key={bucket.id}
              data-testid={`privacy-bucket-${bucket.id}`}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-n1-text-primary">{bucket.label}</span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-primary">
                    {formatBytesDisplay(bucket.bytes)}
                  </span>
                  <span className="text-[11px] font-mono text-n1-text-muted">
                    {bucket.itemCount} item(s)
                  </span>
                  {bucket.protectedCount > 0 && (
                    <Badge variant="warning">
                      {bucket.protectedCount} active protected
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-n1-text-secondary">{bucket.description}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {confirmBucket === bucket.id ? (
                  <>
                    <Button
                      key={`confirm-${bucket.id}`}
                      variant="danger"
                      size="sm"
                      onClick={() => void executeBucketClear(bucket.id)}
                      disabled={busyBucket !== null}
                      data-testid={`privacy-confirm-clear-${bucket.id}`}
                    >
                      Confirm Clear
                    </Button>
                    <Button
                      key={`cancel-${bucket.id}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmBucket(null)}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    key={`idle-${bucket.id}`}
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmBucket(bucket.id)}
                    data-testid={`privacy-clear-${bucket.id}`}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Optional Offline Resource Packs (Reference #offline hairline layout) */}
      <section
        className="grid grid-cols-1 lg:grid-cols-[31%_1fr] gap-8 lg:gap-14 pt-8 border-t border-n1-border"
        data-testid="privacy-offline-packs"
      >
        <div className="space-y-3">
          <h2 className="type-section font-bold text-n1-text-primary">
            Keep tools on this device
          </h2>
          <p className="text-sm text-n1-text-secondary leading-relaxed">
            Choose what to save for use without a connection. Sharing and live rooms still need internet access. Exact file sizes reflect self-hosted <code className="font-mono text-xs">/workers/</code> assets.
          </p>
        </div>

        <div className="divide-y divide-n1-border">
          {pwa.packs.map(pack => {
            const def = pack.definition;
            return (
              <div
                key={def.id}
                data-testid={`offline-pack-${def.id}`}
                className="py-5 first:pt-0 space-y-2.5"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-base font-bold tracking-[-0.02em] text-n1-text-primary">
                    {def.title}
                  </h3>
                  <span className="text-xs font-mono text-n1-text-muted whitespace-nowrap">
                    {pack.installed
                      ? formatBytesDisplay(pack.measuredBytes)
                      : `~${formatBytesDisplay(def.expectedBytes)}`}
                  </span>
                </div>
                <p className="text-sm text-n1-text-secondary leading-relaxed">
                  {def.description}
                </p>
                {pack.downloading && (
                  <div className="space-y-1 pt-1">
                    <div className="h-1.5 rounded-full bg-n1-surface-recessed overflow-hidden">
                      <div
                        className="h-full bg-n1-accent transition-all"
                        style={{ width: `${pack.progressPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-n1-text-muted">
                      Caching {pack.cachedUrlCount}/{pack.totalUrlCount} asset(s) ({pack.progressPct}%)
                    </div>
                  </div>
                )}
                {pack.error && (
                  <p className="text-xs text-n1-warning-text">{pack.error}</p>
                )}

                <div className="flex items-center gap-3 flex-wrap pt-1.5">
                  <Button
                    variant={pack.error ? 'primary' : 'secondary'}
                    size="sm"
                    disabled={pack.downloading || (!pack.installed && !pwa.isOnline)}
                    onClick={() => void handleTogglePack(def.id, pack.installed)}
                    data-testid={`offline-pack-btn-${def.id}`}
                  >
                    {pack.downloading
                      ? 'Saving…'
                      : pack.error
                        ? 'Try again'
                        : pack.installed
                          ? 'Remove'
                          : 'Save offline'}
                  </Button>
                  {pack.installed && (
                    <span className="text-xs font-medium text-n1-success-text">
                      Saved offline
                    </span>
                  )}
                  <span className="text-[11px] font-mono text-n1-text-muted ml-auto">
                    {def.urls.length} asset(s)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Session Recovery Configuration */}
      <Card variant="raised" className="p-5 sm:p-6 space-y-4" data-testid="privacy-recovery-controls">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
              Opt-In Session Recovery Controls
            </h2>
            <p className="text-xs text-n1-text-secondary">
              Workspace layout (tabs &amp; split geometry) persists locally when enabled. Unsaved non-secret inputs and retained IndexedDB file references require explicit opt-in; missing files are reported if evicted. Interrupted background jobs are marked clearly—only local retryable jobs offer manual restart, never auto-retrying Drops or network uploads. Passwords, tokens, auth headers, and clipboard items are{' '}
              <strong className="text-n1-text-primary">never</strong> saved.
            </p>
          </div>
          <Badge variant={recoveryPrefs.enabled ? 'success' : 'muted'}>
            {recoveryPrefs.enabled ? 'Recovery Active' : 'Disabled'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="rounded-xl border border-n1-border bg-n1-surface p-3.5 flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={recoveryPrefs.enabled}
              onChange={e => updateRecoveryPrefs({ enabled: e.target.checked })}
              className="mt-0.5 rounded border-n1-border"
              data-testid="recovery-toggle-enabled"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-n1-text-primary">Workspace Layout Recovery</div>
              <div className="text-[11px] text-n1-text-muted">Restore open tabs &amp; split pane geometry.</div>
            </div>
          </label>

          <label className="rounded-xl border border-n1-border bg-n1-surface p-3.5 flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={recoveryPrefs.persistPrivateDrafts}
              disabled={!recoveryPrefs.enabled}
              onChange={e => updateRecoveryPrefs({ persistPrivateDrafts: e.target.checked })}
              className="mt-0.5 rounded border-n1-border"
              data-testid="recovery-toggle-drafts"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-n1-text-primary">Persist Private Drafts (Opt-In)</div>
              <div className="text-[11px] text-n1-text-muted">Save non-secret tool inputs, Image/PDF settings &amp; Flow drafts.</div>
            </div>
          </label>

          <label className="rounded-xl border border-n1-border bg-n1-surface p-3.5 flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={recoveryPrefs.retainLocalAssets}
              disabled={!recoveryPrefs.enabled}
              onChange={e => updateRecoveryPrefs({ retainLocalAssets: e.target.checked })}
              className="mt-0.5 rounded border-n1-border"
              data-testid="recovery-toggle-assets"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-n1-text-primary">Retain Local File Refs (Opt-In)</div>
              <div className="text-[11px] text-n1-text-muted">Keep IndexedDB asset references across reloads.</div>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-n1-border-subtle">
          <div className="flex items-center gap-2 text-xs text-n1-text-secondary">
            <span>Retention Window:</span>
            <select
              value={recoveryPrefs.retentionHours}
              onChange={e => updateRecoveryPrefs({ retentionHours: Number(e.target.value) })}
              aria-label="Session recovery retention hours"
              className="rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1 text-xs text-n1-text-primary focus-ring"
            >
              <option value={1}>1 hour</option>
              <option value={6}>6 hours</option>
              <option value={24}>24 hours (Default)</option>
              <option value={72}>3 days</option>
              <option value={168}>7 days</option>
            </select>
            {recoveryMeta.savedAt && (
              <span className="font-mono text-[11px] text-n1-text-muted">
                Snapshot: {recoveryMeta.tabCount} tab(s), {formatBytesDisplay(recoveryMeta.bytes)}
              </span>
            )}
          </div>
          <Link href="/workspace">
            <Button variant="secondary" size="sm">Open Workspace →</Button>
          </Link>
        </div>
      </Card>

      {/* Local vs Network Operations Matrix */}
      <Card variant="raised" className="p-5 sm:p-6 space-y-4">
        <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
          Local-Only vs. Network-Required Operations
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {readinessMatrix.map(row => (
            <div
              key={row.feature}
              className="rounded-lg border border-n1-border bg-n1-surface px-3.5 py-2.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-n1-text-primary">{row.feature}</span>
                <Badge
                  variant={
                    row.statusBadge === 'Network Only' || row.requiresNetwork
                      ? 'muted'
                      : row.statusBadge === 'Conditional Offline'
                        ? 'gold'
                        : row.availableOffline
                          ? 'success'
                          : 'warning'
                  }
                >
                  {row.statusBadge ??
                    (row.requiresNetwork
                      ? 'Network Only'
                      : row.availableOffline
                        ? 'Offline Ready'
                        : 'Needs Pack')}
                </Badge>
              </div>
              <p className="text-[11px] text-n1-text-muted">{row.reason}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
