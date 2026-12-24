'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { WorkspaceContainer } from '../shell/WorkspacePrimitives';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { useToast } from '../../hooks/use-toast';
import { useLensItems, lensStore } from '../../lib/inspection/lens-store';
import {
  serializeChecksumManifest,
  serializeInspectionCsv,
  serializeInspectionJson,
} from '../../lib/inspection/export';
import { SafeFilePreview } from './SafeFilePreview';
import { openClipboardDrawer } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import {
  DEV_STUDIO_TARGET,
  FILE_STUDIO_TARGET,
  FLOW_TARGET,
  IMAGE_STUDIO_TARGET,
  MEDIA_STUDIO_TARGET,
  OCR_STUDIO_TARGET,
  PDF_STUDIO_TARGET,
} from '../../lib/handoff/handoff-store';
import { cn, formatBytes } from '../../lib/utils';

const CONFIDENCE_STYLES: Record<string, { label: string; cls: string }> = {
  'verified-signature': {
    label: 'Verified Signature',
    cls: 'bg-n1-success-soft text-n1-success-text border-n1-success-border',
  },
  'probable-format': {
    label: 'Inferred / Probable',
    cls: 'bg-n1-info-soft text-n1-info-text border-n1-info-border',
  },
  'extension-only': {
    label: 'Extension Only',
    cls: 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border',
  },
  'extension-mismatch': {
    label: 'Extension Mismatch',
    cls: 'bg-n1-error-soft text-n1-error-text border-n1-error-border',
  },
  malformed: {
    label: 'Malformed / Empty',
    cls: 'bg-n1-error-soft text-n1-error-text border-n1-error-border',
  },
  unknown: {
    label: 'Unknown Binary',
    cls: 'bg-n1-surface-raised text-n1-text-muted border-n1-border',
  },
};

export function InspectionWorkbench() {
  const router = useRouter();
  const { toast } = useToast();
  const { items, selectedId } = useLensItems();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragging, setDragging] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [expectedHash, setExpectedHash] = useState('');
  const [includeSensitiveExport, setIncludeSensitiveExport] = useState(false);

  const selectedItem = useMemo(
    () => items.find(i => i.id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  const stats = useMemo(() => {
    let totalBytes = 0;
    let mismatchCount = 0;
    let supportedCount = 0;
    for (const it of items) {
      totalBytes += it.size;
      if (it.detection.isMismatch) mismatchCount += 1;
      if (it.detection.confidence !== 'unknown' && it.detection.confidence !== 'malformed') {
        supportedCount += 1;
      }
    }
    return {
      totalBytes,
      mismatchCount,
      supportedCount,
      unsupportedCount: items.length - supportedCount,
    };
  }, [items]);

  const handleImportFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    const res = await lensStore.importFiles(arr);
    if (res.rejectedCount > 0) {
      toast({
        variant: 'warning',
        title: `Imported ${res.added.length} files`,
        description: `Skipped ${res.rejectedCount} due to 120-file workbench cap.`,
      });
    }
  };

  const downloadText = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSendToTool = async (targetSlug: string, ids: string[]) => {
    const res = await lensStore.sendToTool(ids, targetSlug, 'workspace-new-tab');
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
      return;
    }
    router.push('/workspace');
  };

  const toggleChecked = (id: string) => {
    setCheckedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const checksumMatchState = useMemo(() => {
    const clean = expectedHash.trim().toLowerCase();
    if (!clean || !selectedItem?.checksums) return null;
    if (clean === selectedItem.checksums.sha256.toLowerCase()) return 'sha256';
    if (clean === selectedItem.checksums.sha512.toLowerCase()) return 'sha512';
    return 'mismatch';
  }, [expectedHash, selectedItem]);

  return (
    <WorkspaceContainer size="wide" className="py-5 sm:py-8 space-y-5">
      {/* ── Header & Primary Actions ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider bg-n1-tools-soft text-n1-tools border border-n1-tools-border">
              N1 Lens • 100% Local Inspection
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-n1-text-primary">
            Universal File Inspector
          </h1>
          <p className="text-xs sm:text-sm text-n1-text-secondary">
            Verify true magic-byte signatures, inspect image/PDF/media/archive metadata, match Apple .AAE sidecars, compute streaming SHA-256/SHA-512 checksums, and send files directly into N1 tools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={e => {
              void handleImportFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
            id="n1-lens-file-input"
          />
          <Button
            variant="primary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px]"
          >
            + Import Files
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openClipboardDrawer()}
            className="min-h-[42px]"
          >
            N1 Clipboard
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openActivityDrawer()}
            className="min-h-[42px]"
          >
            N1 Activity
          </Button>
        </div>
      </div>

      {/* ── Dropzone / Batch Summary Toolbar ── */}
      <div
        onDragOver={e => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          void handleImportFiles(e.dataTransfer.files);
        }}
        className={cn(
          'rounded-2xl border-2 border-dashed p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4',
          dragging
            ? 'border-n1-accent bg-n1-accent-soft'
            : 'border-n1-border bg-n1-surface'
        )}
      >
        <div className="space-y-1">
          <p className="text-sm font-semibold text-n1-text-primary">
            {items.length === 0
              ? 'Drop files here or click Import Files to inspect locally'
              : `${items.length} file(s) loaded • ${formatBytes(stats.totalBytes)} total (${stats.supportedCount} recognized, ${stats.mismatchCount} mismatch)`}
          </p>
          <p className="text-xs text-n1-text-muted">
            Zero uploads • Signature verification does not guarantee file safety • Checksums hash in 1 MB chunks
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void lensStore.computeBatchChecksums()}
            >
              Hash All (SHA-256)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                downloadText(
                  `n1-lens-report-${Date.now()}.json`,
                  serializeInspectionJson(items, { includeSensitiveMetadata: includeSensitiveExport }),
                  'application/json'
                )
              }
            >
              Export JSON
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                downloadText(
                  `n1-lens-report-${Date.now()}.csv`,
                  serializeInspectionCsv(items, { includeSensitiveMetadata: includeSensitiveExport }),
                  'text/csv'
                )
              }
            >
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!items.some(i => Boolean(i.checksums?.sha256))}
              onClick={() =>
                downloadText(
                  `n1-checksums-${Date.now()}.sha256`,
                  serializeChecksumManifest(items),
                  'text/plain'
                )
              }
            >
              Manifest .sha256
            </Button>
            <Button variant="danger" size="sm" onClick={() => lensStore.clearAll()}>
              Clear All
            </Button>
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-n1-text-secondary">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSensitiveExport}
              onChange={e => setIncludeSensitiveExport(e.target.checked)}
              className="rounded border-n1-border text-n1-accent"
            />
            <span>Include device/GPS/author flags inside exported JSON/CSV reports</span>
          </label>
        </div>
      )}

      {/* ── Main Inspection Workbench ── */}
      {items.length > 0 && selectedItem && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Desktop Asset Rail + Mobile Horizontal File Strip */}
          <div className="lg:col-span-3 space-y-2">
            <div className="flex items-center justify-between px-1 text-xs font-semibold text-n1-text-secondary">
              <span>Files ({items.length})</span>
              {checkedIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleSendToTool('image-converter', checkedIds)}
                  className="text-n1-accent-text hover:underline font-mono cursor-pointer"
                >
                  Send {checkedIds.length} → Converter
                </button>
              )}
            </div>

            <div className="flex lg:flex-col gap-2 overflow-x-auto lg:max-h-[580px] lg:overflow-y-auto pb-1">
              {items.map(it => {
                const active = it.id === selectedItem.id;
                const badge = CONFIDENCE_STYLES[it.detection.confidence] ?? CONFIDENCE_STYLES.unknown!;
                return (
                  <div
                    key={it.id}
                    className={cn(
                      'shrink-0 w-56 lg:w-full rounded-xl border p-3 transition-colors flex flex-col gap-1.5',
                      active
                        ? 'border-n1-accent-border bg-n1-accent-soft/60'
                        : 'border-n1-border bg-n1-surface hover:bg-n1-surface-raised'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={checkedIds.includes(it.id)}
                        onChange={() => toggleChecked(it.id)}
                        aria-label={`Select ${it.name}`}
                        className="mt-1 rounded border-n1-border shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => lensStore.selectItem(it.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-n1-text-primary truncate">
                          {it.name}
                        </div>
                        <div className="text-[11px] font-mono text-n1-text-muted">
                          {it.detection.formatLabel} • {formatBytes(it.size)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => lensStore.removeItem(it.id)}
                        aria-label={`Remove ${it.name}`}
                        className="text-xs text-n1-text-muted hover:text-n1-error-text px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cn('text-[10px] font-mono px-1.5 py-0.5 rounded border', badge.cls)}>
                        {badge.label}
                      </span>
                      {it.duplicateGroupId && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-n1-warning-border bg-n1-warning-soft text-n1-warning-text">
                          {it.duplicateGroupId}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center Safe Preview + Integrity Verification */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-n1-text-primary truncate">
                    {selectedItem.name}
                  </h2>
                  <p className="text-xs font-mono text-n1-text-muted">
                    Signature: {selectedItem.detection.signatureHex || 'None'}
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void lensStore.sendToClipboard(selectedItem.id).then(r => {
                      toast({
                        variant: r.ok ? 'success' : 'warning',
                        title: r.ok ? 'Added to N1 Clipboard' : 'Clipboard Notice',
                        description: r.ok ? `${selectedItem.name} stored in current session shelf.` : r.message,
                      });
                    })
                  }
                >
                  + N1 Clipboard
                </Button>
              </div>

              {selectedItem.detection.warnings.length > 0 && (
                <div role="status" className="space-y-1.5">
                  {selectedItem.detection.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg border border-n1-warning-border bg-n1-warning-soft text-xs text-n1-warning-text"
                    >
                      {w}
                    </div>
                  ))}
                </div>
              )}

              <SafeFilePreview item={selectedItem} />
            </div>

            {/* Checksum & Integrity Box */}
            <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-secondary">
                  Cryptographic Checksums (Local Streaming)
                </h3>
                <div className="flex items-center gap-2">
                  {selectedItem.checksumStatus === 'hashing' || selectedItem.checksumStatus === 'queued' ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => lensStore.cancelChecksum(selectedItem.id)}
                    >
                      Cancel Hash
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void lensStore.computeChecksum(selectedItem.id)}
                    >
                      {selectedItem.checksums ? 'Recalculate Hash' : 'Calculate SHA-256 / SHA-512'}
                    </Button>
                  )}
                </div>
              </div>

              {(selectedItem.checksumStatus === 'hashing' || selectedItem.checksumStatus === 'queued') && (
                <ProgressBar value={selectedItem.checksumProgress} label="Streaming 1 MB chunks..." />
              )}

              {selectedItem.checksums && (
                <div className="space-y-2 text-xs font-mono">
                  <div className="p-2.5 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-n1-text-muted">
                      <span>SHA-256 ({selectedItem.checksums.durationMs} ms)</span>
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard?.writeText(selectedItem.checksums!.sha256)}
                        className="text-n1-accent-text hover:underline cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <div className="break-all text-n1-text-primary select-all">
                      {selectedItem.checksums.sha256}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-n1-text-muted">
                      <span>SHA-512</span>
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard?.writeText(selectedItem.checksums!.sha512)}
                        className="text-n1-accent-text hover:underline cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                    <div className="break-all text-n1-text-secondary select-all text-[11px]">
                      {selectedItem.checksums.sha512}
                    </div>
                  </div>

                  <div className="pt-1 space-y-1.5">
                    <label htmlFor="expected-checksum-input" className="block text-[11px] font-sans text-n1-text-secondary">
                      Verify against expected SHA-256 or SHA-512 digest:
                    </label>
                    <input
                      id="expected-checksum-input"
                      type="text"
                      value={expectedHash}
                      onChange={e => setExpectedHash(e.target.value)}
                      placeholder="Paste expected hex digest..."
                      className="w-full px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
                    />
                    {checksumMatchState && (
                      <div
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg border text-xs font-semibold',
                          checksumMatchState === 'mismatch'
                            ? 'border-n1-error-border bg-n1-error-soft text-n1-error-text'
                            : 'border-n1-success-border bg-n1-success-soft text-n1-success-text'
                        )}
                      >
                        {checksumMatchState === 'mismatch'
                          ? 'Digest mismatch — file bytes do not match expected hash.'
                          : `Exact ${checksumMatchState.toUpperCase()} match verified.`}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Structured Metadata, AAE Companion & Tool Recommendations */}
          <div className="lg:col-span-4 space-y-4">
            {/* Sensitive Privacy Flags */}
            {selectedItem.sensitiveMetadataFlags.length > 0 && (
              <div className="rounded-2xl border border-n1-warning-border bg-n1-warning-soft p-4 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-n1-warning-text">
                  Metadata Privacy Notice
                </h3>
                <ul className="list-disc ml-4 text-xs text-n1-text-primary space-y-0.5">
                  {selectedItem.sensitiveMetadataFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-n1-text-muted">
                  Location coordinates are never resolved through external mapping services.
                </p>
              </div>
            )}

            {/* Apple AAE Sidecar Panel */}
            {selectedItem.aae && (
              <div className="rounded-2xl border border-n1-accent-border bg-n1-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-n1-accent-text">
                    Apple .AAE Sidecar Companion
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text uppercase">
                    {selectedItem.aae.matchStatus}
                  </span>
                </div>
                <p className="text-xs text-n1-text-secondary">
                  AAE files hold XML/binary property-list adjustment recipes — not raster pixels. Pair with the original HEIC/JPG below to convert.
                </p>
                <div className="text-xs font-mono space-y-1 p-2.5 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle">
                  <div>Plist: {selectedItem.aae.plistFormat.toUpperCase()}</div>
                  {selectedItem.aae.formatIdentifier && (
                    <div>Format ID: {selectedItem.aae.formatIdentifier}</div>
                  )}
                  <div>Adjustments: {selectedItem.aae.summaryText}</div>
                </div>

                {selectedItem.aae.candidateIds.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-n1-text-secondary block">
                      Select matching original photo:
                    </label>
                    <select
                      value={selectedItem.aae.matchedOriginalId ?? ''}
                      onChange={e => lensStore.setManualAaeMatch(selectedItem.id, e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary"
                    >
                      <option value="">Choose candidate original...</option>
                      {selectedItem.aae.candidateIds.map(cid => {
                        const cand = items.find(x => x.id === cid);
                        return (
                          <option key={cid} value={cid}>
                            {cand?.relativePath || cand?.name || cid}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {selectedItem.aae.matchedOriginalId && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleSendToTool('image-converter', [selectedItem.id])}
                    className="w-full"
                  >
                    Send Original + .AAE to Image Converter →
                  </Button>
                )}
              </div>
            )}

            {/* Structured Technical Attributes */}
            <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-secondary">
                Technical Metadata
              </h3>
              <dl className="divide-y divide-n1-border-subtle text-xs font-mono">
                {[
                  ['Detected Format', selectedItem.detection.formatLabel],
                  ['Declared Extension', selectedItem.extension ? `.${selectedItem.extension}` : 'None'],
                  ['Declared MIME', selectedItem.declaredMimeType],
                  ['Detected MIME', selectedItem.detection.detectedMime],
                  ['Byte Size', `${formatBytes(selectedItem.size)} (${selectedItem.size.toLocaleString()} B)`],
                  ['Modified', new Date(selectedItem.lastModified).toUTCString()],
                  ...(selectedItem.relativePath ? [['Relative Path', selectedItem.relativePath]] : []),
                  ...(selectedItem.image && selectedItem.image.width > 0
                    ? [
                        ['Dimensions', `${selectedItem.image.width} × ${selectedItem.image.height} px`],
                        ['Megapixels', `${selectedItem.image.megapixels} MP`],
                        ['Aspect Ratio', selectedItem.image.aspectRatio],
                        ['Color Model', selectedItem.image.colorModel || 'Unknown'],
                        ...(selectedItem.image.bitDepth ? [['Bit Depth', `${selectedItem.image.bitDepth}-bit`]] : []),
                        [
                          'Est. Decoded RAM',
                          `~${formatBytes(selectedItem.image.estimatedDecodedRamBytes)} (estimate)`,
                        ],
                        ['ICC Profile', selectedItem.image.hasColorProfile ? 'Present' : 'Not detected'],
                        ...(selectedItem.image.cameraMake
                          ? [['Camera Make', selectedItem.image.cameraMake]]
                          : []),
                        ...(selectedItem.image.cameraModel
                          ? [['Camera Model', selectedItem.image.cameraModel]]
                          : []),
                        ...(selectedItem.image.dateTaken
                          ? [['Date Taken', selectedItem.image.dateTaken]]
                          : []),
                        ...(selectedItem.image.iso ? [['ISO', String(selectedItem.image.iso)]] : []),
                      ]
                    : []),
                  ...(selectedItem.pdf
                    ? [
                        ['PDF Version', selectedItem.pdf.pdfVersion],
                        ['Encrypted', selectedItem.pdf.isEncrypted ? 'Yes' : 'No'],
                        [
                          'Page Count',
                          selectedItem.pdf.pageCount !== null
                            ? String(selectedItem.pdf.pageCount)
                            : 'Locked / Unavailable',
                        ],
                        ...(selectedItem.pdf.pageDimensions
                          ? [['First Page', selectedItem.pdf.pageDimensions]]
                          : []),
                        ...(selectedItem.pdf.title ? [['Title', selectedItem.pdf.title]] : []),
                        ...(selectedItem.pdf.author ? [['Author', selectedItem.pdf.author]] : []),
                      ]
                    : []),
                  ...(selectedItem.media
                    ? [
                        ['Container', selectedItem.media.container],
                        ...(selectedItem.media.durationSeconds !== undefined
                          ? [['Duration', `${selectedItem.media.durationSeconds}s`]]
                          : []),
                        ...(selectedItem.media.width && selectedItem.media.height
                          ? [['Resolution', `${selectedItem.media.width} × ${selectedItem.media.height}`]]
                          : []),
                        ...(selectedItem.media.sampleRateHz
                          ? [['Sample Rate', `${selectedItem.media.sampleRateHz} Hz`]]
                          : []),
                        ...(selectedItem.media.audioChannels
                          ? [['Channels', String(selectedItem.media.audioChannels)]]
                          : []),
                        ...(selectedItem.media.estimatedBitrateKbps
                          ? [['Est. Bitrate', `~${selectedItem.media.estimatedBitrateKbps} kbps`]]
                          : []),
                      ]
                    : []),
                  ...(selectedItem.text
                    ? [
                        ['Encoding', selectedItem.text.encoding],
                        ['Newlines', selectedItem.text.newlineFormat],
                        [
                          selectedItem.text.isSampled ? 'Sampled Lines' : 'Total Lines',
                          String(selectedItem.text.lineCount),
                        ],
                        [
                          selectedItem.text.isSampled ? 'Sampled Words' : 'Total Words',
                          String(selectedItem.text.wordCount),
                        ],
                        ...(selectedItem.text.jsonSummary
                          ? [['JSON Status', selectedItem.text.jsonSummary]]
                          : []),
                        ...(selectedItem.text.xmlSummary
                          ? [['XML Status', selectedItem.text.xmlSummary]]
                          : []),
                        ...(selectedItem.text.csvDelimiter
                          ? [
                              [
                                'CSV Format',
                                `${selectedItem.text.csvDelimiter} • ${selectedItem.text.csvColumns} cols`,
                              ],
                            ]
                          : []),
                      ]
                    : []),
                ].map(([label, val]) => (
                  <div key={label} className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-n1-text-muted shrink-0">{label}</dt>
                    <dd className="text-n1-text-primary text-right break-all select-all">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Registry-Driven Compatible Tools */}
            <div className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3 min-w-0">
              <div className="space-y-2.5 min-w-0">
                <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-secondary">
                  Open in a Studio
                </h3>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                {(selectedItem.detection.category === 'image' || selectedItem.detection.formatId === 'aae') && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const res = await lensStore.sendToTool(
                        [selectedItem.id],
                        IMAGE_STUDIO_TARGET,
                        'standalone'
                      );
                      if (res.ok) {
                        router.push('/studio/image');
                      } else {
                        toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                      }
                    }}
                  >
                    Open in Image Studio →
                  </Button>
                )}
                {selectedItem.detection.formatId === 'pdf' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const res = await lensStore.sendToTool(
                        [selectedItem.id],
                        PDF_STUDIO_TARGET,
                        'standalone'
                      );
                      if (res.ok) {
                        router.push('/studio/pdf');
                      } else {
                        toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                      }
                    }}
                  >
                    Open in PDF Studio →
                  </Button>
                )}
                {(selectedItem.detection.category === 'text' ||
                  selectedItem.detection.formatId === 'sqlite' ||
                  ['.json', '.yaml', '.yml', '.toml', '.xml', '.csv', '.tsv', '.log', '.sql', '.sqlite', '.db', '.js', '.ts', '.html', '.css', '.env'].some(ext =>
                    selectedItem.name.toLowerCase().endsWith(ext)
                  )) && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const res = await lensStore.sendToTool(
                        [selectedItem.id],
                        DEV_STUDIO_TARGET,
                        'standalone'
                      );
                      if (res.ok) {
                        router.push('/studio/developer');
                      } else {
                        toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                      }
                    }}
                  >
                    Open in Dev Studio →
                  </Button>
                )}
                {(selectedItem.detection.category === 'audio' ||
                  selectedItem.detection.category === 'video' ||
                  ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.mp4', '.mov', '.srt', '.vtt'].some(ext =>
                    selectedItem.name.toLowerCase().endsWith(ext)
                  )) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      const res = await lensStore.sendToTool(
                        [selectedItem.id],
                        MEDIA_STUDIO_TARGET,
                        'standalone'
                      );
                      if (res.ok) {
                        router.push('/studio/media');
                      } else {
                        toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                      }
                    }}
                  >
                    Open in Media Studio →
                  </Button>
                )}
                {(selectedItem.detection.category === 'image' ||
                  selectedItem.detection.formatId === 'pdf') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      const res = await lensStore.sendToTool(
                        [selectedItem.id],
                        OCR_STUDIO_TARGET,
                        'standalone'
                      );
                      if (res.ok) {
                        router.push('/studio/ocr');
                      } else {
                        toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                      }
                    }}
                  >
                    Open in OCR Studio →
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const res = await lensStore.sendToTool(
                      [selectedItem.id],
                      FLOW_TARGET,
                      'standalone'
                    );
                    if (res.ok) {
                      router.push('/flow');
                    } else {
                      toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                    }
                  }}
                >
                  Open in N1 Flow →
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const res = await lensStore.sendToTool(
                      [selectedItem.id],
                      FILE_STUDIO_TARGET,
                      'standalone'
                    );
                    if (res.ok) {
                      router.push('/studio/file');
                    } else {
                      toast({ variant: 'warning', title: 'Handoff blocked', description: res.message });
                    }
                  }}
                >
                  Open in File Studio →
                </Button>
                </div>
              </div>
              <div className="pt-2 border-t border-n1-border-subtle space-y-2 min-w-0">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-n1-text-muted">
                  Quick Tools
                </h4>
                {selectedItem.recommendations.length === 0 ? (
                  <p className="text-xs text-n1-text-muted">
                    Use one of the Studios above — no separate quick-tool shortcut is needed for this format.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedItem.recommendations.map(rec => (
                      <div
                        key={rec.slug}
                        className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-n1-text-primary break-words">
                            {rec.title}
                          </div>
                          <div className="text-[11px] text-n1-text-secondary break-words">
                            {rec.compatible ? rec.reason : rec.unavailableReason}
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!rec.compatible}
                          onClick={() => void handleSendToTool(rec.slug, [selectedItem.id])}
                          className="shrink-0"
                        >
                          Open →
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceContainer>
  );
}
