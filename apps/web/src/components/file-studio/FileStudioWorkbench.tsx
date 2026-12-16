'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { useToast } from '../../hooks/use-toast';
import { formatBytes } from '../../lib/utils';
import {
  FILE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  handoffStore,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { processingEngine } from '../../lib/processing/engine';
import { StudioPresetsPopover } from '../flow/StudioPresetsPopover';
import { registerFileStudioOperations } from '../../lib/file-studio/operations';
import {
  FILE_STUDIO_LIMITS,
  type BatchRenameConfig,
  type DuplicateScanResult,
  type FileChecksumEntry,
  type FileStudioSection,
  type OrganizationStrategy,
  type StagedStudioFile,
} from '../../lib/file-studio/types';
import {
  ArchivePanel,
  CryptoFilePanel,
  DuplicatesPanel,
  FolderAnalyzerPanel,
  IntegrityPanel,
  OrganizePanel,
  RenamePanel,
  TextUtilitiesPanel,
} from './FileStudioPanels';

const SECTIONS: Array<{
  id: FileStudioSection;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
}> = [
  { id: 'rename', label: 'Batch Rename', shortLabel: 'Rename', badge: 'Safe Copy', description: 'Prefix/suffix/regex/numbering with collision-free ZIP export' },
  { id: 'archive', label: 'Archive Manager', shortLabel: 'Archive', badge: 'ZIP', description: 'Create safe ZIPs & inspect/extract without traversal or bombs' },
  { id: 'analyze', label: 'Folder Analyzer', shortLabel: 'Analyze', badge: 'Stats', description: 'Folder tree breakdown, file types & largest item inspection' },
  { id: 'duplicates', label: 'Duplicate Finder', shortLabel: 'Dupes', badge: 'SHA-256', description: 'Exact byte-size + SHA-256 matching (no silent auto-delete)' },
  { id: 'integrity', label: 'Integrity & Diff', shortLabel: 'Hashes', badge: 'Verify', description: 'SHA-256/512 verification, manifests & byte comparison' },
  { id: 'organize', label: 'Organization Plan', shortLabel: 'Organize', badge: 'Rules', description: 'Group copies by type, date, size or custom folder rule' },
  { id: 'text', label: 'Text & BOM', shortLabel: 'Text', badge: 'UTF-8/16', description: 'BOM inspection, UTF-8/UTF-16 encoding & LF/CRLF normalize' },
  { id: 'crypto', label: 'Encrypt / Decrypt', shortLabel: 'Crypto', badge: 'AES-GCM', description: 'Authenticated AES-256-GCM + PBKDF2-SHA-256 container' },
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function FileStudioWorkbench() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const filesInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const sessionIdRef = useRef(`file_studio_${Date.now()}`);
  const activeJobIdRef = useRef<string | null>(null);

  const [section, setSection] = useState<FileStudioSection>('rename');
  const [files, setFiles] = useState<StagedStudioFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [duplicateResult, setDuplicateResult] = useState<DuplicateScanResult | null>(null);
  const [checksumEntries, setChecksumEntries] = useState<FileChecksumEntry[]>([]);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const filesRef = useRef<StagedStudioFile[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    registerFileStudioOperations();
  }, []);

  useEffect(() => {
    const m = searchParams?.get('mode') || searchParams?.get('tab');
    if (SECTIONS.some(s => s.id === m)) {
      setSection(m as FileStudioSection);
    }
  }, [searchParams]);

  // Cleanup staged SharedAssetStore references cleanly on unmount
  useEffect(() => {
    return () => {
      filesRef.current.forEach(f => {
        if (f.assetId) void sharedAssetStore.release(f.assetId);
      });
    };
  }, []);

  const stageFiles = async (rawList: File[]) => {
    if (rawList.length === 0) return;
    const roomLeft = FILE_STUDIO_LIMITS.maxStagedFiles - files.length;
    const accepted = rawList.slice(0, Math.max(0, roomLeft));
    const added: StagedStudioFile[] = [];

    for (const file of accepted) {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const ref = await sharedAssetStore.acquireFromBlob({
        blob: file,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        ownerId: 'studio:file',
        sessionId: sessionIdRef.current,
        retention: 'temporary',
      });
      added.push({
        id: `fs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        relativePath: rel,
        size: file.size,
        lastModified: file.lastModified,
        mimeType: file.type || 'application/octet-stream',
        assetId: ref.id,
      });
    }
    setFiles(prev => [...prev, ...added]);
    toast({ variant: 'success', title: `Staged ${added.length} local file(s)` });
  };

  useIncomingToolHandoff(FILE_STUDIO_TARGET, async handoff => {
    const incoming: File[] = [];
    for (const ref of handoff.assetRefs) {
      const blob = await sharedAssetStore.readBlob(ref.id);
      if (blob) {
        incoming.push(new File([blob], ref.filename, { type: ref.mimeType }));
      }
    }
    if (incoming.length > 0) {
      await stageFiles(incoming);
    }
  });

  const handleClearAll = () => {
    for (const f of files) {
      if (f.assetId) void sharedAssetStore.release(f.assetId);
    }
    setFiles([]);
    setDuplicateResult(null);
    setChecksumEntries([]);
  };

  const runTrackedJob = async <TConfig, TOutput>(
    operationId: string,
    labelSafe: string,
    config: TConfig
  ): Promise<TOutput> => {
    setBusy(true);
    setProgressPct(5);
    setProgressLabel(labelSafe);
    const { job, promise } = processingEngine.submitJob<TConfig, { files: StagedStudioFile[] }, TOutput>({
      ownerId: 'studio:file',
      operationId,
      labelSafe,
      input: { files },
      config,
    });
    activeJobIdRef.current = job.id;
    const unsub = processingEngine.jobStore.subscribe(jobs => {
      const match = jobs.find(j => j.id === job.id);
      if (match) {
        setProgressPct(match.progress);
        setProgressLabel(match.stageLabel || labelSafe);
      }
    });
    try {
      return await promise;
    } finally {
      unsub();
      activeJobIdRef.current = null;
      setBusy(false);
    }
  };

  const handleCancelActiveJob = () => {
    if (activeJobIdRef.current) {
      processingEngine.cancelJob(activeJobIdRef.current);
      setBusy(false);
      toast({ variant: 'info', title: 'Job cancellation requested' });
    }
  };

  const handleInspectInLens = async () => {
    if (files.length === 0) return;
    const res = await handoffStore.dispatchToTool({
      sourceOwner: 'studio:file',
      targetSlug: LENS_INSPECTOR_TARGET,
      kind: 'files',
      title: `File Studio (${files.length} files)`,
      files: files.slice(0, 20).map(f => f.file),
      mode: 'standalone',
    });
    if (res.ok) router.push('/inspect');
  };

  const activeMeta = SECTIONS.find(s => s.id === section) ?? SECTIONS[0]!;

  return (
    <div className="space-y-4 pb-16 lg:pb-6">
      <header className="rounded-2xl border border-n1-border bg-n1-surface p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-n1-text-primary">
              N1 File Studio
            </h1>
            <Badge variant="success">100% Browser-Local</Badge>
            <Badge variant="muted">{files.length} staged</Badge>
          </div>
          <p className="text-xs text-n1-text-secondary truncate">{activeMeta.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={filesInputRef}
            type="file"
            multiple
            onChange={e => {
              const list = Array.from(e.target.files || []);
              e.target.value = '';
              void stageFiles(list);
            }}
            className="hidden"
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            onChange={e => {
              const list = Array.from(e.target.files || []);
              e.target.value = '';
              void stageFiles(list);
            }}
            className="hidden"
          />
          <Button variant="primary" size="sm" onClick={() => filesInputRef.current?.click()}>
            + Add Files
          </Button>
          <Button variant="secondary" size="sm" onClick={() => folderInputRef.current?.click()}>
            + Add Folder
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="lg:hidden min-h-[40px]"
            onClick={() => setMobileSheetOpen(v => !v)}
          >
            Modules ({activeMeta.shortLabel})
          </Button>
          {files.length > 0 && (
            <>
              <Button variant="secondary" size="sm" onClick={() => void handleInspectInLens()}>
                Inspect in Lens
              </Button>
              <Button variant="ghost" size="sm" onClick={handleClearAll}>
                Clear ({formatBytes(files.reduce((acc, f) => acc + f.size, 0))})
              </Button>
            </>
          )}
          <StudioPresetsPopover category="file" />
          <Link
            href="/tools"
            className="inline-flex items-center min-h-[36px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-recessed text-xs font-medium text-n1-text-secondary"
          >
            All 32 Tools
          </Link>
        </div>
      </header>

      {mobileSheetOpen && (
        <div className="lg:hidden rounded-2xl border border-n1-border bg-n1-surface p-3 grid grid-cols-2 gap-2">
          {SECTIONS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileSheetOpen(false);
              }}
              className={`min-h-[48px] p-2.5 rounded-xl text-left border cursor-pointer ${
                section === item.id
                  ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                  : 'border-n1-border bg-n1-surface-recessed text-n1-text-secondary'
              }`}
            >
              <div className="text-xs font-semibold">{item.label}</div>
              <div className="text-[10px] opacity-80">{item.badge}</div>
            </button>
          ))}
        </div>
      )}

      {busy && (
        <div className="p-3 rounded-xl border border-n1-accent-border bg-n1-surface flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex justify-between text-xs font-mono text-n1-text-secondary">
              <span className="truncate">{progressLabel}</span>
              <span>{progressPct}%</span>
            </div>
            <ProgressBar value={progressPct} />
          </div>
          <Button variant="secondary" size="sm" onClick={handleCancelActiveJob}>
            Cancel
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="hidden lg:flex lg:col-span-3 xl:col-span-2 flex-col gap-1.5 p-2.5 rounded-2xl border border-n1-border bg-n1-surface sticky top-4">
          {SECTIONS.map(item => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'bg-n1-accent text-n1-accent-foreground'
                    : 'hover:bg-n1-surface-hover text-n1-text-secondary'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{item.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-n1-surface/20 text-n1-accent-foreground'
                        : 'bg-n1-surface-recessed text-n1-text-muted'
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-9 xl:col-span-10 min-w-0 rounded-2xl border border-n1-border bg-n1-surface-recessed p-3 sm:p-4">
          {section === 'rename' && (
            <RenamePanel
              files={files}
              busy={busy}
              onExportRenamedZip={async cfg => {
                const res = await runTrackedJob<BatchRenameConfig, { blob: Blob; filename: string; count: number }>(
                  'studio.file.batch-rename',
                  `Batch Rename (${files.length} files)`,
                  cfg
                );
                downloadBlob(res.blob, res.filename);
                toast({ variant: 'success', title: `Exported ${res.count} renamed copies (.zip)` });
              }}
            />
          )}
          {section === 'archive' && (
            <ArchivePanel
              files={files}
              busy={busy}
              onCreateZip={async (preserveFolders, archiveName) => {
                const res = await runTrackedJob<
                  { preserveFolders: boolean; archiveName: string },
                  { blob: Blob; filename: string }
                >('studio.file.archive-zip', `Build ZIP (${archiveName})`, {
                  preserveFolders,
                  archiveName,
                });
                downloadBlob(res.blob, res.filename);
                toast({ variant: 'success', title: `Downloaded ${res.filename}` });
              }}
            />
          )}
          {section === 'analyze' && <FolderAnalyzerPanel files={files} />}
          {section === 'duplicates' && (
            <DuplicatesPanel
              files={files}
              busy={busy}
              scanResult={duplicateResult}
              onRunDuplicateScan={async () => {
                const res = await runTrackedJob<Record<string, never>, DuplicateScanResult>(
                  'studio.file.find-duplicates',
                  `Duplicate Scan (${files.length} files)`,
                  {}
                );
                setDuplicateResult(res);
              }}
              onRemoveStagedDuplicatesKeepFirst={removeIds => {
                files
                  .filter(f => removeIds.has(f.id) && f.assetId)
                  .forEach(f => void sharedAssetStore.release(f.assetId!));
                setFiles(prev => prev.filter(f => !removeIds.has(f.id)));
                toast({ variant: 'info', title: `Unstaged ${removeIds.size} duplicate copy file(s)` });
              }}
            />
          )}
          {section === 'integrity' && (
            <IntegrityPanel
              files={files}
              busy={busy}
              checksumEntries={checksumEntries}
              onComputeChecksums={async () => {
                const res = await runTrackedJob<
                  { format: 'sha256sum' },
                  { entries: FileChecksumEntry[]; manifestText: string }
                >('studio.file.checksum-manifest', `Checksums (${files.length} files)`, {
                  format: 'sha256sum',
                });
                setChecksumEntries(res.entries);
              }}
            />
          )}
          {section === 'organize' && (
            <OrganizePanel
              files={files}
              busy={busy}
              onExportOrganizedZip={async (strategy, customPattern) => {
                const res = await runTrackedJob<
                  { strategy: OrganizationStrategy; customPattern: string },
                  { blob: Blob; filename: string }
                >('studio.file.organize-zip', `Organize Copies (${strategy})`, {
                  strategy,
                  customPattern,
                });
                downloadBlob(res.blob, res.filename);
                toast({ variant: 'success', title: `Exported ${res.filename}` });
              }}
            />
          )}
          {section === 'text' && <TextUtilitiesPanel files={files} />}
          {section === 'crypto' && <CryptoFilePanel files={files} />}
        </section>
      </div>

      {/* Mobile Bottom Dock */}
      <nav
        aria-label="File Studio mobile modules"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-n1-border bg-n1-surface px-1.5 py-1.5 grid grid-cols-4 gap-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        {SECTIONS.slice(0, 4).map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`min-h-[42px] px-1 py-1 rounded-lg text-[10px] font-medium truncate cursor-pointer ${
              section === item.id
                ? 'bg-n1-accent text-n1-accent-foreground font-semibold'
                : 'text-n1-text-secondary'
            }`}
          >
            {item.shortLabel}
          </button>
        ))}
      </nav>
    </div>
  );
}
