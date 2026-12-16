'use client';

import React, { useEffect, useState } from 'react';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { Badge } from '../../../ui/Badge';
import { formatBytes } from '../../../../lib/utils';
import { buildAaeMetadataExportJson } from '../../../../lib/image-converter/aae-matcher';
import { getSharedImageWorkerPool } from '../../../../lib/image-converter/worker-pool';
import {
  createTrackedObjectUrl,
  revokeTrackedObjectUrl,
} from '../../../../lib/image-converter/memory-manager';
import {
  exportConversionReportFile,
  getConvertedBlobForItem,
  triggerBrowserBlobDownload,
} from '../../../../lib/image-converter/download-manager';
import {
  ConversionSummaryReport,
  PerFileSettingsOverride,
  QueueItem,
} from '../../../../lib/image-converter/types';

/* ── 1. Before/After Comparison Slider Modal ─────────────────────────────── */
export function BeforeAfterModal({
  item,
  sessionId,
  nativeHeicSupported,
  onClose,
}: {
  item: QueueItem | null;
  sessionId: string;
  nativeHeicSupported: boolean;
  onClose: () => void;
}) {
  const [sliderPos, setSliderPos] = useState(50);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    const urlsToRevoke: string[] = [];
    const previewAbort = new AbortController();
    const previewWorkerPool = getSharedImageWorkerPool();

    async function loadPreviews() {
      if (!item) return;
      setLoading(true);
      setPreviewError(null);
      setBeforeUrl(null);
      setAfterUrl(null);

      try {
        const outBlob = await getConvertedBlobForItem(item, sessionId);
        if (!cancelled && outBlob) {
          const outUrl = createTrackedObjectUrl(outBlob);
          urlsToRevoke.push(outUrl);
          setAfterUrl(outUrl);
        }

        const fmt = item.detection.detectedFormat;
        if (
          fmt === 'jpg' ||
          fmt === 'jpeg' ||
          fmt === 'png' ||
          fmt === 'webp' ||
          fmt === 'gif' ||
          fmt === 'bmp' ||
          fmt === 'avif' ||
          ((fmt === 'heic' || fmt === 'heif') && nativeHeicSupported)
        ) {
          const srcUrl = createTrackedObjectUrl(item.file);
          urlsToRevoke.push(srcUrl);
          if (!cancelled) setBeforeUrl(srcUrl);
        } else {
          const previewResult = await previewWorkerPool.runJob({
            jobId: `preview_${item.id}_${Date.now()}`,
            file: item.file,
            sourceFormat: fmt,
            lowMemoryMode: true,
            nativeHeicSupported,
            signal: previewAbort.signal,
            settings: {
              outputFormat: 'png',
              quality: 90,
              resizeMode: 'custom',
              targetWidth: 1400,
              targetHeight: 1400,
              scalePercent: 100,
              maintainAspectRatio: true,
              fitMode: 'fit-within',
              rotation: 0,
              flipHorizontal: false,
              flipVertical: false,
              preserveTransparency: true,
              backgroundColor: '#ffffff',
              preserveOriginalFilename: true,
              filenamePrefix: '',
              filenameSuffix: '',
              sequentialNaming: false,
              sequentialStart: 1,
              metadataMode: 'strip-all',
              applyExperimentalAaeAdjustments: false,
            },
          });
          if (previewResult.blob && !cancelled) {
            const srcUrl = createTrackedObjectUrl(previewResult.blob);
            urlsToRevoke.push(srcUrl);
            setBeforeUrl(srcUrl);
          }
        }
      } catch (err) {
        if (!cancelled && !previewAbort.signal.aborted) {
          setPreviewError(
            err instanceof Error ? err.message : 'Unable to render comparison preview.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPreviews();

    return () => {
      cancelled = true;
      previewAbort.abort();
      for (const u of urlsToRevoke) {
        revokeTrackedObjectUrl(u);
      }
    };
  }, [item, sessionId, nativeHeicSupported]);

  if (!item) return null;

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      title={`Compare: ${item.name}`}
      description={`${item.detection.detectedFormat.toUpperCase()} (${formatBytes(item.size)}) ${
        item.outputSize !== undefined
          ? `→ ${item.outputFormat?.toUpperCase()} (${formatBytes(item.outputSize)})`
          : '(not converted yet)'
      }`}
      size="xl"
    >
      <div className="space-y-4">
        {loading && (
          <div className="h-64 rounded-xl bg-n1-surface border border-n1-border-subtle flex items-center justify-center text-xs text-n1-text-secondary">
            Decoding preview locally in browser...
          </div>
        )}

        {previewError && (
          <div className="p-4 rounded-xl bg-n1-error-soft border border-n1-error-border text-xs text-n1-error-text">
            {previewError}
          </div>
        )}

        {!loading && beforeUrl && (
          <div className="space-y-3">
            <div className="relative w-full h-[340px] sm:h-[440px] rounded-xl overflow-hidden border border-n1-border bg-n1-surface-recessed select-none">
              {/* Checkerboard for transparent comparison */}
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg, #2a2a3c 25%, transparent 25%), linear-gradient(-45deg, #2a2a3c 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2a3c 75%), linear-gradient(-45deg, transparent 75%, #2a2a3c 75%)',
                  backgroundSize: '20px 20px',
                  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
                }}
              />

              {/* After (Converted) base layer */}
              {afterUrl ? (
                <img
                  src={afterUrl}
                  alt="Converted output preview"
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
              ) : (
                <img
                  src={beforeUrl}
                  alt="Original image preview"
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
              )}

              {/* Before (Original) clipped overlay */}
              {afterUrl && (
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <img
                    src={beforeUrl}
                    alt="Original input preview"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              {/* Divider bar */}
              {afterUrl && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)] pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-n1-purple text-white border-2 border-white flex items-center justify-center text-[10px] font-bold shadow">
                    ↔
                  </div>
                </div>
              )}

              {/* Labels */}
              <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-n1-surface-overlay/90 border border-n1-border text-[11px] font-mono text-n1-text-primary pointer-events-none">
                Before · {item.detection.detectedFormat.toUpperCase()} ({formatBytes(item.size)})
              </div>
              {afterUrl && (
                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-n1-surface-overlay/90 border border-n1-success-border text-[11px] font-mono text-n1-success-text pointer-events-none">
                  After · {item.outputFormat?.toUpperCase()} ({formatBytes(item.outputSize || 0)})
                </div>
              )}
            </div>

            {afterUrl && (
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-n1-text-muted">Original</span>
                <input
                  type="range"
                  aria-label="Before and after comparison position"
                  min={0}
                  max={100}
                  value={sliderPos}
                  onChange={e => setSliderPos(Number(e.target.value))}
                  className="flex-1 accent-n1-purple cursor-ew-resize"
                />
                <span className="text-[11px] font-mono text-n1-text-muted">Converted</span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
          <div className="p-2.5 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Source Dims</div>
            <div className="text-n1-text-primary">
              {item.dimensions ? `${item.dimensions.width} × ${item.dimensions.height}` : '—'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Output Dims</div>
            <div className="text-n1-text-primary">
              {item.outputDimensions
                ? `${item.outputDimensions.width} × ${item.outputDimensions.height}`
                : '—'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">EXIF / GPS</div>
            <div className="text-n1-text-primary">
              {item.status === 'completed'
                ? item.metadataPreserved
                  ? item.gpsStripped
                    ? 'Kept (GPS stripped)'
                    : 'Preserved'
                  : 'Stripped / N/A'
                : 'Pending'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Duration</div>
            <div className="text-n1-text-primary">
              {item.processingMs !== undefined ? `${item.processingMs} ms` : '—'}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ── 2. Apple AAE Sidecar Inspector & Manual Link Resolver Modal ────────── */
export function AaeInspectorModal({
  aaeItem,
  allItems,
  onLinkManualOriginal,
  onClose,
}: {
  aaeItem: QueueItem | null;
  allItems: QueueItem[];
  onLinkManualOriginal: (aaeId: string, originalImageId: string | null) => void;
  onClose: () => void;
}) {
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');

  const eligibleOriginals = allItems.filter(it =>
    ['jpg', 'jpeg', 'heic', 'heif'].includes(it.detection.detectedFormat)
  );

  useEffect(() => {
    if (!aaeItem) return;
    setSelectedCandidateId(
      aaeItem.aaeMatch?.matchedImageId || aaeItem.aaeMatch?.candidateImageIds[0] || ''
    );
  }, [aaeItem]);

  if (!aaeItem) return null;

  const data = aaeItem.aaeData;
  const match = aaeItem.aaeMatch;

  const handleExportJson = () => {
    const json = buildAaeMetadataExportJson([aaeItem], allItems);
    const blob = new Blob([json], { type: 'application/json' });
    triggerBrowserBlobDownload(blob, `${aaeItem.name}.metadata.json`);
  };

  return (
    <Modal
      isOpen={Boolean(aaeItem)}
      onClose={onClose}
      title={`Apple AAE Sidecar: ${aaeItem.name}`}
      description="AAE files contain non-destructive Apple Photos edit instructions — not raster pixels."
      size="lg"
    >
      <div className="space-y-4 text-xs">
        {/* Match Status Box */}
        <div className="p-3.5 rounded-xl border border-n1-border bg-n1-surface space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-n1-text-primary">Original Image Association</span>
            <Badge
              variant={
                match?.status === 'Original image matched'
                  ? 'success'
                  : match?.status === 'Ambiguous original match'
                  ? 'warning'
                  : 'error'
              }
              size="sm"
            >
              {match?.status || 'Original image missing'}
            </Badge>
          </div>
          <p className="text-n1-text-secondary">{match?.reason}</p>

          <div className="pt-2 flex flex-col sm:flex-row gap-2">
            <select
              value={selectedCandidateId}
              onChange={e => setSelectedCandidateId(e.target.value)}
              className="flex-1 px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary"
            >
              <option value="">-- Unlink / No original selected --</option>
              {eligibleOriginals.map(img => (
                <option key={img.id} value={img.id}>
                  {img.relativePath} ({img.detection.detectedFormat.toUpperCase()} · {formatBytes(img.size)})
                  {match?.candidateImageIds.includes(img.id) ? ' ★ Suggested' : ''}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onLinkManualOriginal(aaeItem.id, selectedCandidateId || null);
                onClose();
              }}
            >
              Save Association
            </Button>
          </div>
        </div>

        {/* Parsed Plist Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono">
          <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Plist Encoding</div>
            <div className="text-n1-text-primary">{data?.format || 'unknown'}</div>
          </div>
          <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Format Identifier</div>
            <div className="text-n1-text-primary">
              {data?.adjustmentFormatIdentifier || 'Not specified'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Editor Bundle ID</div>
            <div className="text-n1-text-primary">
              {data?.adjustmentEditorBundleID || 'Unknown'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-n1-surface border border-n1-border-subtle">
            <div className="text-[10px] text-n1-text-muted">Timestamp</div>
            <div className="text-n1-text-primary">
              {data?.adjustmentTimestamp || 'None'}
            </div>
          </div>
        </div>

        {/* Limitations & Opaque Data Disclosure */}
        {data?.hasUnsupportedOpaqueAdjustments && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-amber-200">
            <div className="font-semibold">
              Apple Proprietary Edit Reconstruction Disclosure
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px]">
              {data.unsupportedReasons.map((r, idx) => (
                <li key={idx}>{r}</li>
              ))}
            </ul>
            <p className="text-[11px] text-amber-100/90 pt-1">
              Recommended workflow: Either convert the matched original HEIC/JPG unedited photo, or use Apple Photos “Export Photo / Unmodified vs Edited” to import an already-rendered JPG/HEIC containing the final baked edits.
            </p>
          </div>
        )}

        {/* Decoded Operations */}
        {data && data.operations.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-semibold text-n1-text-secondary">
              Decoded Operations ({data.operations.length})
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-n1-border-subtle rounded-lg border border-n1-border-subtle bg-n1-surface">
              {data.operations.map((op, idx) => (
                <div key={idx} className="p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-n1-text-primary">
                      {op.identifier}
                    </span>
                    <span className="ml-2 text-[11px] text-n1-text-muted">
                      {op.isRenderable ? 'Experimental renderable' : 'Opaque Apple CoreImage'}
                    </span>
                  </div>
                  <Badge variant={op.enabled ? 'primary' : 'muted'} size="sm">
                    {op.enabled ? 'Enabled' : 'Disabled'}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-n1-border-subtle">
          <Button variant="secondary" size="sm" onClick={handleExportJson}>
            Export AAE Metadata JSON
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ── 3. Per-File Override Settings Modal ─────────────────────────────────── */
export function FileOverrideModal({
  item,
  onSave,
  onClose,
}: {
  item: QueueItem | null;
  onSave: (itemId: string, override: PerFileSettingsOverride | undefined) => void;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<string>(item?.overrideSettings?.outputFormat || '');
  const [quality, setQuality] = useState<string>(
    item?.overrideSettings?.quality !== undefined ? String(item.overrideSettings.quality) : ''
  );
  const [rotation, setRotation] = useState<string>(
    item?.overrideSettings?.rotation !== undefined ? String(item.overrideSettings.rotation) : ''
  );
  const [experimentalAae, setExperimentalAae] = useState<string>(
    item?.overrideSettings?.applyExperimentalAaeAdjustments === undefined
      ? 'inherit'
      : item.overrideSettings.applyExperimentalAaeAdjustments
      ? 'on'
      : 'off'
  );

  useEffect(() => {
    if (!item) return;
    setFormat(item.overrideSettings?.outputFormat || '');
    setQuality(
      item.overrideSettings?.quality !== undefined ? String(item.overrideSettings.quality) : ''
    );
    setRotation(
      item.overrideSettings?.rotation !== undefined ? String(item.overrideSettings.rotation) : ''
    );
    setExperimentalAae(
      item.overrideSettings?.applyExperimentalAaeAdjustments === undefined
        ? 'inherit'
        : item.overrideSettings.applyExperimentalAaeAdjustments
        ? 'on'
        : 'off'
    );
  }, [item]);

  if (!item) return null;

  const handleApply = () => {
    const next: PerFileSettingsOverride = {};
    if (format) next.outputFormat = format as PerFileSettingsOverride['outputFormat'];
    if (quality) next.quality = Math.max(10, Math.min(100, Number(quality) || 90));
    if (rotation !== '') next.rotation = Number(rotation) as PerFileSettingsOverride['rotation'];
    if (experimentalAae !== 'inherit') {
      next.applyExperimentalAaeAdjustments = experimentalAae === 'on';
    }
    onSave(item.id, Object.keys(next).length > 0 ? next : undefined);
    onClose();
  };

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      title={`Per-File Settings: ${item.name}`}
      description="Override global pipeline settings for this individual file."
      size="sm"
    >
      <div className="space-y-3 text-xs">
        <div>
          <label className="block text-n1-text-secondary font-medium mb-1">
            Output Format Override
          </label>
          <select
            value={format}
            onChange={e => setFormat(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface text-n1-text-primary"
          >
            <option value="">Use global setting</option>
            <option value="jpg">JPG</option>
            <option value="jpeg">JPEG</option>
            <option value="png">PNG (Lossless)</option>
            <option value="webp">WebP</option>
            <option value="bmp">BMP (Uncompressed)</option>
          </select>
        </div>

        <div>
          <label className="block text-n1-text-secondary font-medium mb-1">
            Quality Override (10–100, blank = global)
          </label>
          <input
            type="number"
            min={10}
            max={100}
            placeholder="Inherit global quality"
            value={quality}
            onChange={e => setQuality(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface text-n1-text-primary font-mono"
          />
        </div>

        <div>
          <label className="block text-n1-text-secondary font-medium mb-1">
            Rotation Override
          </label>
          <select
            value={rotation}
            onChange={e => setRotation(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface text-n1-text-primary"
          >
            <option value="">Use global rotation</option>
            <option value="0">0°</option>
            <option value="90">90° CW</option>
            <option value="180">180°</option>
            <option value="270">270° CW</option>
          </select>
        </div>

        {item.linkedAaeIds && item.linkedAaeIds.length > 0 && (
          <div>
            <label className="block text-n1-text-secondary font-medium mb-1">
              Experimental AAE Edit Render
            </label>
            <select
              value={experimentalAae}
              onChange={e => setExperimentalAae(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface text-n1-text-primary"
            >
              <option value="inherit">Use global setting</option>
              <option value="on">Attempt experimental AAE render</option>
              <option value="off">Convert unedited original only</option>
            </select>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-n1-border-subtle">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onSave(item.id, undefined);
              onClose();
            }}
          >
            Reset Overrides
          </Button>
          <Button variant="primary" size="sm" onClick={handleApply}>
            Save Override
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ── 4. Batch Conversion Summary Modal ───────────────────────────────────── */
export function ConversionSummaryModal({
  report,
  isOpen,
  onClose,
}: {
  report: ConversionSummaryReport | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!report) return null;

  const savedLabel =
    report.actualSavingsBytes >= 0
      ? `Saved ${formatBytes(report.actualSavingsBytes)} (${report.actualSavingsPercent}%)`
      : `Expanded by ${formatBytes(Math.abs(report.actualSavingsBytes))} (${Math.abs(report.actualSavingsPercent)}%)`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Batch Conversion Summary"
      description="All metrics below are computed directly from actual converted files."
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono">
          {[
            ['Total Imported', String(report.totalImportedFiles)],
            ['Convertible Images', String(report.convertibleImages)],
            ['Converted Successfully', String(report.successfullyConverted)],
            ['Failed Conversions', String(report.failedConversions)],
            ['Skipped Files', String(report.skippedFiles)],
            ['Matched AAE Sidecars', String(report.matchedAaeFiles)],
            ['Unmatched / Ambiguous AAE', `${report.unmatchedAaeFiles} / ${report.ambiguousAaeFiles}`],
            ['Original Combined Size', formatBytes(report.originalCombinedSize)],
            ['Converted Combined Size', formatBytes(report.convertedCombinedSize)],
            ['Storage Delta', savedLabel],
            ['Total Duration', `${(report.totalProcessingDurationMs / 1000).toFixed(2)}s`],
            ['Storage Backend', report.storageBackend.toUpperCase()],
          ].map(([label, val]) => (
            <div key={label} className="p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface">
              <div className="text-[10px] text-n1-text-muted">{label}</div>
              <div className="text-n1-text-primary font-semibold mt-0.5">{val}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-n1-border-subtle">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => exportConversionReportFile(report, 'json')}
            >
              Export JSON Report
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => exportConversionReportFile(report, 'csv')}
            >
              Export CSV Report
            </Button>
          </div>
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ── 5. Concise In-App Usage Guide Modal ─────────────────────────────────── */
export function UsageGuideModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Universal Batch Image Converter Guide"
      description="Understanding Apple AAE sidecars, HEIC decoding, large batch memory optimization, and privacy."
      size="lg"
    >
      <div className="space-y-4 text-xs text-n1-text-secondary leading-relaxed">
        <section className="p-3.5 rounded-xl bg-n1-surface border border-n1-border-subtle space-y-1.5">
          <h3 className="font-bold text-n1-text-primary text-sm">
            1. Apple HEIC / HEIF &amp; AAE Sidecar Files
          </h3>
          <p>
            When copying photos off an iPhone or USB pendrive, Apple often creates pairs like{' '}
            <code className="font-mono text-n1-purple-light">IMG_1001.HEIC</code> alongside{' '}
            <code className="font-mono text-n1-purple-light">IMG_1001.AAE</code>.
          </p>
          <p>
            An <strong>.AAE file is an XML/binary property list recipe, NOT an image</strong>. This tool automatically detects AAE sidecars, links them to their matching original HEIC/JPG files in the same folder, flags missing or ambiguous pairs, and lets you manually link pairs or export the AAE metadata JSON.
          </p>
          <p className="text-n1-warning-text font-medium">
            Why proprietary edits aren’t cloned pixel-for-pixel: Apple Photos’ Smart Tone, Depth/Portrait Lighting, and Brilliance rely on Apple-only CoreImage shaders. Rather than silently faking a reconstruction, N1 clearly discloses opaque edits and lets you convert the unedited original or enable the Experimental Renderer for basic crop/straighten/mono transforms.
          </p>
        </section>

        <section className="p-3.5 rounded-xl bg-n1-surface border border-n1-border-subtle space-y-1.5">
          <h3 className="font-bold text-n1-text-primary text-sm">
            2. High-Volume Batches (100–1,000+ Photos)
          </h3>
          <ul className="list-disc pl-4 space-y-1">
            <li>
              <strong>Lazy Decoding:</strong> Dropped folders only sniff lightweight headers upfront; full image decoding runs one job at a time inside a bounded Web Worker pool.
            </li>
            <li>
              <strong>Low-Memory Mode &amp; OPFS Disk Cache:</strong> When supported, converted files stream into your browser’s Origin Private File System instead of piling up in RAM.
            </li>
            <li>
              <strong>Direct Folder Save &amp; Multi-Part ZIPs:</strong> In Chrome/Edge, “Save to Folder” writes files directly to disk with zero ZIP memory overhead. Otherwise, large batches automatically split into safer multi-part ZIP archives.
            </li>
          </ul>
        </section>

        <section className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-1">
          <h3 className="font-bold text-emerald-400 text-sm">
            3. Zero-Server Privacy Guarantee
          </h3>
          <p>
            Every decoder, EXIF/GPS stripper, encoder, and ZIP builder runs 100% inside your device’s browser runtime. No images, thumbnails, or location tags ever leave your computer or touch N1 servers.
          </p>
        </section>

        <div className="flex justify-end pt-1">
          <Button variant="primary" size="sm" onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </Modal>
  );
}
