'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { formatBytes } from '../../lib/utils';
import { clipboardStore } from '../../lib/clipboard/clipboard-store';
import {
  analyzeFolderStructure,
  buildIntegrityManifest,
  buildRenameMappingManifest,
  compareTwoFilesBinary,
  decryptFileAesGcm,
  encryptFileAesGcm,
  extractSafeZipEntries,
  inspectZipBufferSafe,
  planBatchRename,
  planFileOrganization,
  transformTextEncodingBytes,
  verifyExpectedChecksumMatch,
} from '../../lib/file-studio/engine';
import {
  FILE_STUDIO_LIMITS,
  type BatchRenameConfig,
  type DuplicateScanResult,
  type FileChecksumEntry,
  type OrganizationStrategy,
  type SafeArchiveInspectResult,
  type StagedStudioFile,
  type TextNewlineTarget,
  type TextTargetEncoding,
} from '../../lib/file-studio/types';

function triggerBytesDownload(bytes: Uint8Array, filename: string, mime = 'application/octet-stream') {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerTextDownload(text: string, filename: string, mime = 'text/plain;charset=utf-8') {
  triggerBytesDownload(new TextEncoder().encode(text), filename, mime);
}

// ── 1. Batch Renaming ────────────────────────────────────────────────────────
export function RenamePanel({
  files,
  busy,
  onExportRenamedZip,
}: {
  files: readonly StagedStudioFile[];
  busy: boolean;
  onExportRenamedZip: (cfg: BatchRenameConfig) => Promise<void>;
}) {
  const { toast } = useToast();
  const [cfg, setCfg] = useState<BatchRenameConfig>({
    prefix: '',
    suffix: '',
    find: '',
    replace: '',
    useRegex: false,
    startNumber: 1,
    paddingDigits: 3,
    appendSequence: false,
    nameCase: 'preserve',
    extCase: 'preserve',
    preserveFolderPaths: true,
  });

  const previewResult = useMemo(() => {
    try {
      return { rows: planBatchRename(files, cfg), error: null };
    } catch (err) {
      return { rows: [], error: err instanceof Error ? err.message : String(err) };
    }
  }, [files, cfg]);

  const collisions = previewResult.rows.filter(r => r.collisionResolved).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <label className="text-xs space-y-1">
          <span className="text-n1-text-secondary font-medium">Prefix</span>
          <input
            type="text"
            aria-label="Rename prefix"
            value={cfg.prefix}
            onChange={e => setCfg(p => ({ ...p, prefix: e.target.value }))}
            className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-n1-text-secondary font-medium">Suffix</span>
          <input
            type="text"
            aria-label="Rename suffix"
            value={cfg.suffix}
            onChange={e => setCfg(p => ({ ...p, suffix: e.target.value }))}
            className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-n1-text-secondary font-medium">Find</span>
          <input
            type="text"
            aria-label="Find substring or pattern"
            value={cfg.find}
            onChange={e => setCfg(p => ({ ...p, find: e.target.value }))}
            className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-n1-text-secondary font-medium">Replace With</span>
          <input
            type="text"
            aria-label="Replace text"
            value={cfg.replace}
            onChange={e => setCfg(p => ({ ...p, replace: e.target.value }))}
            className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-primary"
          />
        </label>
      </div>

      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.appendSequence}
            onChange={e => setCfg(p => ({ ...p, appendSequence: e.target.checked }))}
          />
          Numbering
        </label>
        {cfg.appendSequence && (
          <>
            <label className="inline-flex items-center gap-1">
              Start
              <input
                type="number"
                value={cfg.startNumber}
                onChange={e => setCfg(p => ({ ...p, startNumber: Number(e.target.value) || 1 }))}
                className="w-16 px-2 py-1 rounded border border-n1-border bg-n1-surface-recessed font-mono"
              />
            </label>
            <label className="inline-flex items-center gap-1">
              Pad
              <input
                type="number"
                min={1}
                max={6}
                value={cfg.paddingDigits}
                onChange={e => setCfg(p => ({ ...p, paddingDigits: Number(e.target.value) || 3 }))}
                className="w-14 px-2 py-1 rounded border border-n1-border bg-n1-surface-recessed font-mono"
              />
            </label>
          </>
        )}
        <label className="inline-flex items-center gap-1">
          Ext case
          <select
            aria-label="Extension case"
            value={cfg.extCase}
            onChange={e => setCfg(p => ({ ...p, extCase: e.target.value as BatchRenameConfig['extCase'] }))}
            className="px-2 py-1 rounded border border-n1-border bg-n1-surface-recessed font-mono"
          >
            <option value="preserve">Preserve</option>
            <option value="lower">lowercase</option>
            <option value="upper">UPPERCASE</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.useRegex}
            onChange={e => setCfg(p => ({ ...p, useRegex: e.target.checked }))}
          />
          Regex
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.preserveFolderPaths}
            onChange={e => setCfg(p => ({ ...p, preserveFolderPaths: e.target.checked }))}
          />
          Keep folders
        </label>
        {collisions > 0 && <Badge variant="warning">{collisions} collision(s) auto-numbered</Badge>}
      </div>

      {previewResult.error && (
        <div role="alert" className="p-3 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
          {previewResult.error}
        </div>
      )}

      <div className="rounded-xl border border-n1-border bg-n1-surface overflow-auto max-h-64">
        <table className="w-full text-left text-xs font-mono">
          <thead className="bg-n1-surface-recessed border-b border-n1-border-subtle">
            <tr>
              <th className="px-3 py-2">Original Path</th>
              <th className="px-3 py-2">New Copy Path</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n1-border-subtle">
            {previewResult.rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-n1-text-muted font-sans">
                  Add files above to preview non-destructive batch renames.
                </td>
              </tr>
            ) : (
              previewResult.rows.map(row => (
                <tr key={row.fileId}>
                  <td className="px-3 py-1.5 text-n1-text-secondary break-all">{row.originalPath}</td>
                  <td className="px-3 py-1.5 text-n1-accent-text font-semibold break-all">{row.newPath}</td>
                  <td className="px-3 py-1.5">
                    {row.collisionResolved ? (
                      <Badge variant="warning">Collision Resolved</Badge>
                    ) : (
                      <Badge variant="success">Ready</Badge>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-n1-text-muted">
          Originals are never altered on disk; outputs export as renamed copies inside a ZIP archive.
        </span>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={previewResult.rows.length === 0}
            onClick={() => {
              triggerTextDownload(
                buildRenameMappingManifest(previewResult.rows, 'csv'),
                'n1-rename-mapping.csv',
                'text/csv;charset=utf-8'
              );
              toast({ variant: 'success', title: 'Exported CSV mapping' });
            }}
          >
            Export Mapping CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={previewResult.rows.length === 0}
            onClick={() =>
              triggerTextDownload(
                buildRenameMappingManifest(previewResult.rows, 'json'),
                'n1-rename-mapping.json',
                'application/json'
              )
            }
          >
            Mapping JSON
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy || previewResult.rows.length === 0 || Boolean(previewResult.error)}
            onClick={() => void onExportRenamedZip(cfg)}
          >
            {busy ? 'Building ZIP...' : 'Export Renamed Copies (.zip)'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── 2. Safe Archive Manager ──────────────────────────────────────────────────
export function ArchivePanel({
  files,
  busy,
  onCreateZip,
}: {
  files: readonly StagedStudioFile[];
  busy: boolean;
  onCreateZip: (preserveFolders: boolean, archiveName: string) => Promise<void>;
}) {
  const { toast } = useToast();
  const zipInputRef = useRef<HTMLInputElement>(null);
  const [preserveFolders, setPreserveFolders] = useState(true);
  const [archiveName, setArchiveName] = useState('n1-archive.zip');
  const [zipBytes, setZipBytes] = useState<Uint8Array | null>(null);
  const [zipReport, setZipReport] = useState<SafeArchiveInspectResult | null>(null);
  const [selectedEntries, setSelectedEntries] = useState<Record<string, boolean>>({});
  const [extractError, setExtractError] = useState<string | null>(null);

  const handleLoadZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExtractError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const report = inspectZipBufferSafe(bytes);
    setZipBytes(bytes);
    setZipReport(report);
    const defaults: Record<string, boolean> = {};
    for (const entry of report.entries) {
      if (!entry.unsafePath && !entry.isDirectory) defaults[entry.name] = true;
    }
    setSelectedEntries(defaults);
  };

  const handleExtractSelected = async () => {
    if (!zipBytes || !zipReport) return;
    setExtractError(null);
    const chosen = new Set(
      Object.entries(selectedEntries)
        .filter(([, checked]) => checked)
        .map(([name]) => name)
    );
    if (chosen.size === 0) {
      toast({ variant: 'warning', title: 'Select at least one safe ZIP entry' });
      return;
    }
    try {
      const extracted = await extractSafeZipEntries(zipBytes, chosen);
      if (extracted.length === 1 && extracted[0]) {
        triggerBytesDownload(extracted[0].bytes, extracted[0].name.split('/').pop() || 'entry.bin');
        toast({ variant: 'success', title: `Extracted ${extracted[0].name}` });
      } else {
        for (const item of extracted.slice(0, 10)) {
          triggerBytesDownload(item.bytes, item.name.split('/').pop() || 'entry.bin');
        }
        toast({
          variant: 'success',
          title: `Extracted ${extracted.length} safe entries`,
          description: extracted.length > 10 ? 'Downloaded first 10 files individually cleanly.' : undefined,
        });
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            aria-label="ZIP archive filename"
            value={archiveName}
            onChange={e => setArchiveName(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed font-mono text-n1-text-primary"
          />
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-n1-text-secondary">
            <input
              type="checkbox"
              checked={preserveFolders}
              onChange={e => setPreserveFolders(e.target.checked)}
            />
            Preserve folder paths
          </label>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={busy || files.length === 0}
          onClick={() => void onCreateZip(preserveFolders, archiveName)}
        >
          {busy ? 'Compressing...' : `Create Safe ZIP (${files.length} files)`}
        </Button>
      </div>

      <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
              Inspect &amp; Selectively Extract ZIP
            </h3>
            <p className="text-[11px] text-n1-text-muted">
              Blocks `..` traversal, drive/root paths, &gt;250 MB decompression bombs, and &gt;100:1 ratios.
            </p>
          </div>
          <div>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleLoadZip}
              className="hidden"
            />
            <Button variant="secondary" size="sm" onClick={() => zipInputRef.current?.click()}>
              Open .zip Archive
            </Button>
          </div>
        </div>

        {extractError && (
          <div role="alert" className="p-3 rounded-lg border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
            {extractError}
          </div>
        )}

        {zipReport && (
          <div className="space-y-3">
            {zipReport.rejectionReason && (
              <div role="alert" className="p-3 rounded-lg border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
                {zipReport.rejectionReason}
              </div>
            )}
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="muted">{zipReport.entries.length} entries</Badge>
              <Badge variant={zipReport.unsafePathsCount > 0 ? 'error' : 'success'}>
                {zipReport.unsafePathsCount} unsafe path(s) blocked
              </Badge>
              <Badge variant={zipReport.bombRisk ? 'error' : 'muted'}>
                Uncompressed: {formatBytes(zipReport.totalUncompressedBytes)}
              </Badge>
            </div>
            <div className="max-h-60 overflow-auto rounded-lg border border-n1-border-subtle divide-y divide-n1-border-subtle text-xs font-mono">
              {zipReport.entries.map(entry => (
                <label
                  key={entry.name}
                  className="px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      disabled={entry.unsafePath || entry.isDirectory}
                      checked={Boolean(selectedEntries[entry.name])}
                      onChange={e =>
                        setSelectedEntries(p => ({ ...p, [entry.name]: e.target.checked }))
                      }
                    />
                    <span className={entry.unsafePath ? 'text-n1-error-text line-through break-all' : 'text-n1-text-primary break-all'}>
                      {entry.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {entry.unsafePath && <Badge variant="error">Unsafe Path</Badge>}
                    <span className="text-n1-text-muted">{formatBytes(entry.uncompressedBytes)}</span>
                  </div>
                </label>
              ))}
            </div>
            <div className="flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                disabled={zipReport.bombRisk}
                onClick={() => void handleExtractSelected()}
              >
                Extract Selected Safe Entries
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 3. Folder Analyzer ───────────────────────────────────────────────────────
export function FolderAnalyzerPanel({ files }: { files: readonly StagedStudioFile[] }) {
  const [query, setQuery] = useState('');
  const analysis = useMemo(() => analyzeFolderStructure(files), [files]);
  const filteredLargest = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? analysis.largestFiles.filter(f => f.relativePath.toLowerCase().includes(q))
      : analysis.largestFiles;
  }, [analysis.largestFiles, query]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface">
          <div className="text-[11px] text-n1-text-muted">Total Files</div>
          <div className="text-lg font-bold text-n1-text-primary">{analysis.totalFiles}</div>
        </div>
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface">
          <div className="text-[11px] text-n1-text-muted">Total Footprint</div>
          <div className="text-lg font-bold text-n1-text-primary">{formatBytes(analysis.totalBytes)}</div>
        </div>
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface">
          <div className="text-[11px] text-n1-text-muted">Folders</div>
          <div className="text-lg font-bold text-n1-text-primary">{analysis.byFolder.length}</div>
        </div>
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface">
          <div className="text-[11px] text-n1-text-muted">Extensions</div>
          <div className="text-lg font-bold text-n1-text-primary">{analysis.byExtension.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-n1-border bg-n1-surface p-3 space-y-2 max-h-64 overflow-auto">
          <div className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
            By Folder
          </div>
          {analysis.byFolder.map(row => (
            <div key={row.folder} className="flex justify-between text-xs font-mono">
              <span className="text-n1-text-primary truncate">{row.folder}</span>
              <span className="text-n1-text-muted shrink-0">
                {row.fileCount}f · {formatBytes(row.totalBytes)}
              </span>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-n1-border bg-n1-surface p-3 space-y-2 max-h-64 overflow-auto">
          <div className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
            By File Type
          </div>
          {analysis.byExtension.map(row => (
            <div key={row.extension} className="flex justify-between text-xs font-mono">
              <span className="text-n1-accent-text">{row.extension}</span>
              <span className="text-n1-text-muted">
                {row.fileCount}f · {formatBytes(row.totalBytes)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-n1-border bg-n1-surface p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
            Largest Staged Files
          </span>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Filter paths..."
            className="px-2.5 py-1 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
          />
        </div>
        <div className="max-h-48 overflow-auto divide-y divide-n1-border-subtle text-xs font-mono">
          {filteredLargest.map(item => (
            <div key={item.id} className="py-1.5 flex justify-between gap-2">
              <span className="truncate text-n1-text-primary">{item.relativePath}</span>
              <span className="shrink-0 text-n1-text-muted">{formatBytes(item.size)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 4. Exact Duplicate Finder ────────────────────────────────────────────────
export function DuplicatesPanel({
  files,
  busy,
  scanResult,
  onRunDuplicateScan,
  onRemoveStagedDuplicatesKeepFirst,
}: {
  files: readonly StagedStudioFile[];
  busy: boolean;
  scanResult: DuplicateScanResult | null;
  onRunDuplicateScan: () => Promise<void>;
  onRemoveStagedDuplicatesKeepFirst: (keepFirstIds: Set<string>) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-n1-text-primary">
            Exact Byte-Size + SHA-256 Deduplication
          </div>
          <p className="text-[11px] text-n1-text-muted">
            Reports exact byte matches only (perceptual image similarity is in Image Studio). Original files on disk are never deleted automatically.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={busy || files.length < 2}
          onClick={() => void onRunDuplicateScan()}
        >
          {busy ? 'Scanning SHA-256...' : 'Scan Staged Files'}
        </Button>
      </div>

      {scanResult && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="muted">Hashed {scanResult.filesHashed} size-matched candidate(s)</Badge>
            <Badge variant={scanResult.groups.length > 0 ? 'warning' : 'success'}>
              {scanResult.groups.length} exact duplicate group(s)
            </Badge>
            {scanResult.reclaimableBytes > 0 && (
              <Badge variant="info">
                Extra copies size: {formatBytes(scanResult.reclaimableBytes)}
              </Badge>
            )}
            {scanResult.groups.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const removeIds = new Set<string>();
                  for (const g of scanResult.groups) {
                    g.fileIds.slice(1).forEach(id => removeIds.add(id));
                  }
                  onRemoveStagedDuplicatesKeepFirst(removeIds);
                }}
              >
                Unstage Extra Duplicate Copies
              </Button>
            )}
          </div>

          <div className="space-y-2 max-h-64 overflow-auto">
            {scanResult.groups.map(group => (
              <div
                key={group.groupId}
                className="p-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Badge variant="warning">{group.groupId}</Badge>
                  <span className="text-n1-text-muted">
                    {formatBytes(group.sizeBytes)} · SHA-256: {group.sha256.slice(0, 16)}...
                  </span>
                </div>
                <ul className="space-y-0.5 text-n1-text-primary">
                  {group.paths.map((p, idx) => (
                    <li key={`${group.groupId}-${idx}`}>
                      {idx === 0 ? '[Primary] ' : '[Duplicate Copy] '}
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 5. Integrity Utilities ───────────────────────────────────────────────────
export function IntegrityPanel({
  files,
  busy,
  checksumEntries,
  onComputeChecksums,
}: {
  files: readonly StagedStudioFile[];
  busy: boolean;
  checksumEntries: FileChecksumEntry[];
  onComputeChecksums: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [expectedHash, setExpectedHash] = useState('');
  const [compareLeftId, setCompareLeftId] = useState('');
  const [compareRightId, setCompareRightId] = useState('');
  const [compareOutcome, setCompareOutcome] = useState<string | null>(null);

  const verifiedMatches = useMemo(() => {
    if (!expectedHash.trim()) return new Map<string, string>();
    const map = new Map<string, string>();
    for (const entry of checksumEntries) {
      const check = verifyExpectedChecksumMatch(expectedHash, entry.sha256, entry.sha512);
      if (check.validFormat) {
        map.set(
          entry.fileId,
          check.matchedAlgo ? `MATCH (${check.matchedAlgo})` : 'MISMATCH'
        );
      }
    }
    return map;
  }, [expectedHash, checksumEntries]);

  const handleCompareFiles = async () => {
    const left = files.find(f => f.id === compareLeftId) || files[0];
    const right = files.find(f => f.id === compareRightId) || files[1];
    if (!left || !right) {
      toast({ variant: 'warning', title: 'Select two files to compare' });
      return;
    }
    const res = await compareTwoFilesBinary(left.file, right.file);
    setCompareOutcome(
      res.exactMatch
        ? `IDENTICAL BYTE MATCH (${formatBytes(res.leftSize)}, SHA-256: ${res.leftSha256})`
        : `DIFFERENT: Left ${formatBytes(res.leftSize)}, Right ${formatBytes(res.rightSize)}, first diff offset: ${res.firstMismatchOffset ?? 'N/A'}`
    );
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <input
            type="text"
            aria-label="Expected SHA-256 or SHA-512 checksum"
            value={expectedHash}
            onChange={e => setExpectedHash(e.target.value)}
            placeholder="Paste expected SHA-256 or SHA-512 hex to verify..."
            className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-mono text-n1-text-primary"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={busy || files.length === 0}
            onClick={() => void onComputeChecksums()}
          >
            {busy ? 'Hashing...' : `Compute Digests (${files.length})`}
          </Button>
          {checksumEntries.length > 0 && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  triggerTextDownload(
                    buildIntegrityManifest(checksumEntries, 'sha256sum'),
                    'SHA256SUMS.txt'
                  )
                }
              >
                .sha256
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  triggerTextDownload(
                    buildIntegrityManifest(checksumEntries, 'csv'),
                    'n1-checksums.csv',
                    'text/csv;charset=utf-8'
                  )
                }
              >
                Manifest CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  clipboardStore.addTextItem({
                    title: `Checksum Manifest (${checksumEntries.length} files)`,
                    text: buildIntegrityManifest(checksumEntries, 'sha256sum'),
                    type: 'checksum',
                    source: 'tool-output',
                    sourceLabel: 'File Studio',
                  });
                  toast({ variant: 'success', title: 'Manifest added to N1 Clipboard' });
                }}
              >
                + Clipboard
              </Button>
            </>
          )}
        </div>
      </div>

      {checksumEntries.length > 0 && (
        <div className="rounded-xl border border-n1-border bg-n1-surface overflow-auto max-h-56 divide-y divide-n1-border-subtle text-xs font-mono">
          {checksumEntries.map(entry => {
            const verifyStatus = verifiedMatches.get(entry.fileId);
            return (
              <div key={entry.fileId} className="p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-n1-text-primary truncate">{entry.relativePath}</span>
                  {verifyStatus && (
                    <Badge variant={verifyStatus.startsWith('MATCH') ? 'success' : 'error'}>
                      {verifyStatus}
                    </Badge>
                  )}
                </div>
                <div className="text-[11px] text-n1-text-muted break-all">SHA-256: {entry.sha256}</div>
                <div className="text-[11px] text-n1-text-muted break-all">SHA-512: {entry.sha512}</div>
              </div>
            );
          })}
        </div>
      )}

      {files.length >= 2 && (
        <div className="p-3 rounded-xl border border-n1-border bg-n1-surface space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
            Byte-for-Byte Two-File Comparison
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Compare left file"
              value={compareLeftId || files[0]?.id || ''}
              onChange={e => setCompareLeftId(e.target.value)}
              className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed font-mono"
            >
              {files.map(f => (
                <option key={f.id} value={f.id}>
                  {f.relativePath}
                </option>
              ))}
            </select>
            <span>vs</span>
            <select
              aria-label="Compare right file"
              value={compareRightId || files[1]?.id || ''}
              onChange={e => setCompareRightId(e.target.value)}
              className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed font-mono"
            >
              {files.map(f => (
                <option key={f.id} value={f.id}>
                  {f.relativePath}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={() => void handleCompareFiles()}>
              Compare Binary
            </Button>
          </div>
          {compareOutcome && (
            <div className="text-xs font-mono text-n1-accent-text">{compareOutcome}</div>
          )}
        </div>
      )}
    </div>
  );
}

// ── 6. Organization Planner ──────────────────────────────────────────────────
export function OrganizePanel({
  files,
  busy,
  onExportOrganizedZip,
}: {
  files: readonly StagedStudioFile[];
  busy: boolean;
  onExportOrganizedZip: (strategy: OrganizationStrategy, customPattern: string) => Promise<void>;
}) {
  const [strategy, setStrategy] = useState<OrganizationStrategy>('type');
  const [customPattern, setCustomPattern] = useState('{type}/{year}');

  const plan = useMemo(
    () => planFileOrganization(files, strategy, customPattern),
    [files, strategy, customPattern]
  );

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              ['type', 'By File Type'],
              ['date', 'By Date (YYYY-MM)'],
              ['size', 'By Size Bucket'],
              ['custom-pattern', 'Custom Pattern'],
            ] as Array<[OrganizationStrategy, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStrategy(id)}
              className={`min-h-[36px] px-3 py-1 rounded-lg cursor-pointer ${
                strategy === id
                  ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                  : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
              }`}
            >
              {label}
            </button>
          ))}
          {strategy === 'custom-pattern' && (
            <input
              type="text"
              aria-label="Custom folder pattern"
              value={customPattern}
              onChange={e => setCustomPattern(e.target.value)}
              placeholder="{type}/{year}/{ext}"
              className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed font-mono text-n1-text-primary"
            />
          )}
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={busy || plan.length === 0}
          onClick={() => void onExportOrganizedZip(strategy, customPattern)}
        >
          {busy ? 'Exporting...' : 'Export Organized Copies (.zip)'}
        </Button>
      </div>

      <div className="rounded-xl border border-n1-border bg-n1-surface overflow-auto max-h-64 divide-y divide-n1-border-subtle text-xs font-mono">
        {plan.map(row => (
          <div key={row.fileId} className="px-3 py-1.5 flex items-center justify-between gap-2">
            <span className="text-n1-text-secondary truncate">{row.originalPath}</span>
            <span className="text-n1-accent-text font-semibold truncate">{row.targetPath}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 7. Text File Encoding & Newlines ─────────────────────────────────────────
export function TextUtilitiesPanel({ files }: { files: readonly StagedStudioFile[] }) {
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<string>('');
  const [rawBytes, setRawBytes] = useState<Uint8Array>(() =>
    new TextEncoder().encode('Line one\r\nLine two\r\nUTF-8 sample ✓\r\n')
  );
  const [targetFilename, setTargetFilename] = useState('normalized.txt');
  const [targetEncoding, setTargetEncoding] = useState<TextTargetEncoding>('utf-8');
  const [includeBom, setIncludeBom] = useState(false);
  const [newlineTarget, setNewlineTarget] = useState<TextNewlineTarget>('lf');

  const transformed = useMemo(
    () =>
      transformTextEncodingBytes({
        bytes: rawBytes,
        targetEncoding,
        includeBom,
        newlineTarget,
      }),
    [rawBytes, targetEncoding, includeBom, newlineTarget]
  );

  const handleLoadFromStaged = async (id: string) => {
    setSelectedId(id);
    const match = files.find(f => f.id === id);
    if (!match) return;
    if (match.size > FILE_STUDIO_LIMITS.maxTextUtilityBytes) {
      toast({ variant: 'error', title: 'File exceeds 25 MB text limit' });
      return;
    }
    setRawBytes(new Uint8Array(await match.file.arrayBuffer()));
    setTargetFilename(match.name);
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center gap-3 text-xs">
        {files.length > 0 && (
          <select
            aria-label="Pick staged text file"
            value={selectedId}
            onChange={e => void handleLoadFromStaged(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed font-mono"
          >
            <option value="">-- Load staged file --</option>
            {files.map(f => (
              <option key={f.id} value={f.id}>
                {f.relativePath}
              </option>
            ))}
          </select>
        )}
        <label className="inline-flex items-center gap-1.5">
          Target Encoding
          <select
            aria-label="Target text encoding"
            value={targetEncoding}
            onChange={e => setTargetEncoding(e.target.value as TextTargetEncoding)}
            className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed font-mono"
          >
            <option value="utf-8">UTF-8</option>
            <option value="utf-16le">UTF-16 LE</option>
            <option value="utf-16be">UTF-16 BE</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-1.5">
          Newlines
          <select
            aria-label="Target newline format"
            value={newlineTarget}
            onChange={e => setNewlineTarget(e.target.value as TextNewlineTarget)}
            className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface-recessed font-mono"
          >
            <option value="lf">LF (\n)</option>
            <option value="crlf">CRLF (\r\n)</option>
            <option value="preserve">Preserve</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={includeBom}
            onChange={e => setIncludeBom(e.target.checked)}
          />
          Include BOM
        </label>
        <Button
          variant="primary"
          size="sm"
          className="ml-auto"
          onClick={() => triggerBytesDownload(transformed.outputBytes, targetFilename, 'text/plain')}
        >
          Export Normalized File ({formatBytes(transformed.outputBytes.byteLength)})
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="muted">Source BOM: {transformed.detectedBom}</Badge>
        <Badge variant="muted">Source Newlines: {transformed.detectedNewline}</Badge>
        <Badge variant="muted">{transformed.lineCount} lines</Badge>
      </div>

      <pre className="p-3 rounded-xl border border-n1-border bg-n1-surface font-mono text-xs text-n1-text-primary max-h-60 overflow-auto whitespace-pre-wrap">
        {transformed.previewText}
      </pre>
    </div>
  );
}

// ── 8. Authenticated AES-256-GCM File Encryption ─────────────────────────────
export function CryptoFilePanel({ files }: { files: readonly StagedStudioFile[] }) {
  const { toast } = useToast();
  const singleFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(files[0]?.file ?? null);
  const [passphrase, setPassphrase] = useState('');
  const [mode, setMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const activeFile = selectedFile || files[0]?.file || null;

  const handleRunCrypto = async () => {
    setErrorMsg(null);
    setLastSummary(null);
    if (!activeFile) {
      setErrorMsg('Select or drop a file first.');
      return;
    }
    if (!passphrase) {
      setErrorMsg('Enter a passphrase (never persisted).');
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await activeFile.arrayBuffer());
      if (mode === 'encrypt') {
        const res = await encryptFileAesGcm({
          bytes,
          originalFilename: activeFile.name,
          passphrase,
        });
        const outName = `${activeFile.name}.n1enc`;
        triggerBytesDownload(res.encryptedBytes, outName);
        setLastSummary(
          `Encrypted "${activeFile.name}" (${formatBytes(bytes.byteLength)} -> ${formatBytes(res.encryptedBytes.byteLength)}) using AES-256-GCM + PBKDF2-SHA-256 (${res.iterations.toLocaleString()} iterations).`
        );
        toast({ variant: 'success', title: `Encrypted to ${outName}` });
      } else {
        const res = await decryptFileAesGcm({
          containerBytes: bytes,
          passphrase,
        });
        triggerBytesDownload(res.decryptedBytes, res.originalFilename);
        setLastSummary(
          `Authenticated & decrypted "${res.originalFilename}" (${formatBytes(res.decryptedBytes.byteLength)}, PBKDF2 ${res.iterations.toLocaleString()} iters).`
        );
        toast({ variant: 'success', title: `Decrypted ${res.originalFilename}` });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-success-border bg-n1-success-soft text-xs space-y-1">
        <div className="font-semibold text-n1-success-text">
          Web Crypto AES-256-GCM + PBKDF2-HMAC-SHA-256 ({FILE_STUDIO_LIMITS.pbkdf2Iterations.toLocaleString()} iterations)
        </div>
        <p className="text-[11px] text-n1-text-secondary">
          Generates fresh 16-byte CSPRNG salts and 12-byte nonces inside a versioned `N1ENC01` authenticated container. Passphrases live strictly in RAM (never persisted); files cap at 100 MB in-memory and original files on disk remain untouched.
        </p>
      </div>

      <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('encrypt');
              setErrorMsg(null);
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'encrypt'
                ? 'bg-n1-accent text-n1-accent-foreground'
                : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
            }`}
          >
            Encrypt File (.n1enc)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('decrypt');
              setErrorMsg(null);
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'decrypt'
                ? 'bg-n1-accent text-n1-accent-foreground'
                : 'border border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
            }`}
          >
            Decrypt File
          </button>

          <input
            ref={singleFileInputRef}
            type="file"
            onChange={e => {
              const f = e.target.files?.[0] || null;
              e.target.value = '';
              if (f) setSelectedFile(f);
            }}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            onClick={() => singleFileInputRef.current?.click()}
          >
            Pick File
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed">
            <span className="text-n1-text-muted">Target file: </span>
            <span className="font-mono text-n1-text-primary font-semibold">
              {activeFile ? `${activeFile.name} (${formatBytes(activeFile.size)})` : 'None selected'}
            </span>
          </div>
          <input
            type="password"
            aria-label="Encryption or decryption passphrase"
            autoComplete="new-password"
            value={passphrase}
            onChange={e => setPassphrase(e.target.value)}
            placeholder="Enter passphrase (RAM only, never saved)"
            className="px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-recessed font-mono text-n1-text-primary"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-n1-text-muted">
            Wrong passphrases or 1-bit ciphertext tampering fail AES-GCM authentication immediately.
          </span>
          <Button variant="primary" size="sm" disabled={busy || !activeFile} onClick={() => void handleRunCrypto()}>
            {busy ? 'Running Web Crypto...' : mode === 'encrypt' ? 'Encrypt & Download .n1enc' : 'Verify Tag & Decrypt'}
          </Button>
        </div>

        {errorMsg && (
          <div role="alert" className="p-3 rounded-lg border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
            {errorMsg}
          </div>
        )}
        {lastSummary && (
          <div className="p-3 rounded-lg border border-n1-success-border bg-n1-success-soft text-xs font-mono text-n1-success-text">
            {lastSummary}
          </div>
        )}
      </div>
    </div>
  );
}
