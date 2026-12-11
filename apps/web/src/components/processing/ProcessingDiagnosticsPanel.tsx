'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/Card';
import { Switch } from '../ui/Switch';
import { Slider } from '../ui/Slider';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatBytes } from '../../lib/utils';
import {
  detectSharedCapabilities,
  processingEngine,
  type BrowserCapabilitiesSnapshot,
  type ProcessingDiagnosticsSnapshot,
} from '../../lib/processing';

/**
 * Lightweight local Processing Engine Diagnostics & Resource Settings Panel.
 * Surfaces strictly local, sanitized job/worker/asset counters and runtime capability probes
 * without exposing filenames, private user documents, or external telemetry.
 */
export function ProcessingDiagnosticsPanel() {
  const [diag, setDiag] = useState<ProcessingDiagnosticsSnapshot>(() =>
    processingEngine.getDiagnosticsSnapshot()
  );
  const [caps, setCaps] = useState<BrowserCapabilitiesSnapshot | null>(null);
  const [clearedMsg, setClearedMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = processingEngine.subscribeDiagnostics(setDiag);
    detectSharedCapabilities().then(setCaps).catch(() => {});
    return unsub;
  }, []);

  const handleClearTemp = async () => {
    const removed = await processingEngine.clearInactiveTemporaryAssets();
    setClearedMsg(
      removed > 0
        ? `Released ${removed} inactive temporary local asset${removed === 1 ? '' : 's'}.`
        : 'No inactive temporary local assets remaining.'
    );
    setTimeout(() => setClearedMsg(null), 4000);
  };

  return (
    <Card variant="default" data-testid="processing-diagnostics-panel">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle>Shared Processing Engine &amp; Resource Controls</CardTitle>
          <CardDescription>
            Local capability probes, bounded job concurrency preferences, and lifecycle telemetry.
          </CardDescription>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={handleClearTemp}>
          Clear Inactive Temporary Files
        </Button>
      </CardHeader>

      <CardContent className="space-y-6">
        {clearedMsg && (
          <div
            role="status"
            className="p-3 rounded-lg bg-n1-success-soft border border-n1-success-border text-n1-success-text text-xs font-mono"
          >
            {clearedMsg}
          </div>
        )}

        {/* User Resource Preferences */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed/70">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-n1-text-primary">
                Auto Resource Management
              </div>
              <div className="text-[11px] text-n1-text-muted">
                Balances worker slots from hardware hints
              </div>
            </div>
            <Switch
              checked={diag.preferences.autoResourceManagement}
              onCheckedChange={checked =>
                processingEngine.setPreferences({ autoResourceManagement: checked })
              }
              aria-label="Automatic resource management"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-n1-text-primary">Low-Memory Mode</div>
              <div className="text-[11px] text-n1-text-muted">
                Caps heavy media jobs to sequential (1)
              </div>
            </div>
            <Switch
              checked={diag.preferences.lowMemoryMode}
              onCheckedChange={checked =>
                processingEngine.setPreferences({ lowMemoryMode: checked })
              }
              aria-label="Low-memory processing mode"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-n1-text-primary">Worker Concurrency</span>
              <span className="font-mono text-n1-accent-text">
                {diag.preferences.lowMemoryMode ? 1 : diag.preferences.concurrencyLimit}
              </span>
            </div>
            <Slider
              min={1}
              max={4}
              step={1}
              disabled={diag.preferences.lowMemoryMode}
              value={diag.preferences.concurrencyLimit}
              onValueChange={val => processingEngine.setPreferences({ concurrencyLimit: val })}
              aria-label="Processing worker concurrency limit"
            />
          </div>
        </div>

        {/* Live Telemetry Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-center font-mono">
          {[
            { label: 'Active Workers', val: diag.activeWorkers },
            { label: 'Queued Jobs', val: diag.queuedJobs },
            { label: 'Active Jobs', val: diag.activeJobs },
            { label: 'Completed Jobs', val: diag.completedJobs },
            { label: 'Temp Assets', val: diag.temporaryAssetCount },
            { label: 'Active URLs', val: diag.lifecycle.activeUrls },
          ].map(metric => (
            <div
              key={metric.label}
              className="p-3 rounded-lg bg-n1-surface-raised border border-n1-border-subtle"
            >
              <div className="text-[10px] uppercase tracking-wider text-n1-text-muted">
                {metric.label}
              </div>
              <div className="text-lg font-bold text-n1-text-primary mt-0.5">{metric.val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Runtime Timings & Active Workloads */}
          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-2 font-mono">
            <div className="text-[11px] font-bold uppercase tracking-wider text-n1-text-secondary">
              Engine Timing &amp; Storage
            </div>
            <div className="flex justify-between">
              <span className="text-n1-text-muted">Worker Init Time:</span>
              <span className="text-n1-text-primary">
                {diag.workerInitDurationMs !== null ? `${diag.workerInitDurationMs} ms` : 'Lazy (Idle)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-n1-text-muted">Last Job Duration:</span>
              <span className="text-n1-text-primary">
                {diag.lastJobDurationMs !== null ? `${diag.lastJobDurationMs} ms` : 'None yet'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-n1-text-muted">Estimated Asset Pool:</span>
              <span className="text-n1-text-primary">{formatBytes(diag.estimatedAssetBytes)}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-n1-text-muted">Active Workloads:</span>
              <div className="flex flex-wrap gap-1 justify-end">
                {diag.activeWorkloads.length === 0 ? (
                  <Badge variant="outline" size="sm">Idle</Badge>
                ) : (
                  diag.activeWorkloads.map((w, idx) => (
                    <Badge key={`${w}-${idx}`} variant="primary" size="sm">
                      {w}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Browser Capability Matrix */}
          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-n1-text-secondary">
              Detected Runtime Capabilities
            </div>
            {caps ? (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { name: 'Workers', ok: caps.webWorker },
                  { name: 'WASM', ok: caps.wasm },
                  { name: 'OffscreenCanvas', ok: caps.offscreenCanvas },
                  { name: 'OPFS Write', ok: caps.opfsWritable },
                  { name: 'IndexedDB', ok: caps.indexedDb },
                  { name: 'AVIF Encode', ok: caps.canvasEncoders.avif },
                  { name: 'WebP Encode', ok: caps.canvasEncoders.webp },
                  { name: 'Web Crypto', ok: caps.webCrypto },
                  { name: 'WebGL2', ok: caps.webGl2 },
                  { name: 'SAB/COI', ok: caps.sharedArrayBuffer && caps.crossOriginIsolated },
                ].map(item => (
                  <Badge key={item.name} variant={item.ok ? 'success' : 'outline'} size="sm">
                    {item.name}: {item.ok ? 'Yes' : 'No'}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-n1-text-muted font-mono">Probing browser capabilities...</p>
            )}
          </div>
        </div>

        {diag.recentErrors.length > 0 && (
          <div className="p-3.5 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-n1-text-muted">
              Recent Sanitized Errors
            </div>
            {diag.recentErrors.slice(0, 3).map((err, i) => (
              <div key={i} className="text-xs font-mono text-n1-error-text truncate">
                [{err.code}] {err.message}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
