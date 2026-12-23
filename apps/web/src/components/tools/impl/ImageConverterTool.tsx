'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { ProgressBar } from '../../ui/ProgressBar';
import { useToast } from '../../../hooks/use-toast';
import { formatBytes } from '../../../lib/utils';
import {
  buildAaeMetadataExportJson,
  resolveAaeMatches,
} from '../../../lib/image-converter/aae-matcher';
import { detectBrowserCapabilities } from '../../../lib/image-converter/capabilities';
import {
  buildConversionSummaryReport,
  buildOutputFilename,
  calculateBatchStats,
  DEFAULT_CONVERSION_SETTINGS,
  mergeItemSettings,
} from '../../../lib/image-converter/conversion-queue';
import {
  DiskCollisionPolicy,
  downloadSingleConvertedItem,
  getConvertedBlobForItem,
  triggerBrowserBlobDownload,
  writeBlobToDirectoryHandle,
} from '../../../lib/image-converter/download-manager';
import {
  DiscoveredRawFile,
  extractFilesFromDataTransfer,
  extractFilesFromDirectoryHandle,
  ingestDiscoveredFiles,
  IngestionProgress,
  normalizeFileList,
} from '../../../lib/image-converter/ingestion';
import {
  cleanupOpfsSession,
  deleteOpfsEntry,
  isOpfsWritable,
  revokeAllTrackedObjectUrls,
  writeBlobToOpfs,
} from '../../../lib/image-converter/memory-manager';
import {
  BrowserCapabilities,
  ConversionSettings,
  ConversionSummaryReport,
  PerFileSettingsOverride,
  QueueItem,
} from '../../../lib/image-converter/types';
import { isConvertibleImageFormat } from '../../../lib/image-converter/validation';
import { disposeSharedImageWorkerPool } from '../../../lib/image-converter/worker-pool';
import {
  imageBatchConvertAdapter,
  archiveZipBuildAdapter,
  registerImageConverterAdapters,
  type ImageConvertAdapterInput,
  type ZipBuildAdapterInput,
} from '../../../lib/image-converter/adapter';
import { processingEngine } from '../../../lib/processing/engine';
import { sharedAssetStore } from '../../../lib/processing/asset-store';
import { setHeavyWorkload } from '../../../lib/graphics/workload-coordinator';
import {
  useWorkspaceInstanceMeta,
  useWorkspaceScopedState,
} from '../../../lib/workspace/instance-state';
import {
  handoffStore,
  IMAGE_STUDIO_TARGET,
  useIncomingToolHandoff,
} from '../../../lib/handoff/handoff-store';
import { workspaceStore } from '../../../lib/workspace/workspace-store';
import { SettingsSidebar } from './image-converter/SettingsSidebar';
import { QueueList, QueueViewMode } from './image-converter/QueueList';
import {
  AaeInspectorModal,
  BeforeAfterModal,
  ConversionSummaryModal,
  FileOverrideModal,
  UsageGuideModal,
} from './image-converter/Modals';

type QueueFilter =
  | 'all'
  | 'convertible'
  | 'heic'
  | 'aae-all'
  | 'aae-unmatched'
  | 'animated'
  | 'completed'
  | 'failed';

type SortField = 'order' | 'name' | 'size' | 'format' | 'status';

export function ImageConverterTool() {
  const { toast } = useToast();
  const router = useRouter();
  const workspaceMeta = useWorkspaceInstanceMeta();
  const isWorkspaceManaged = Boolean(workspaceMeta?.isWorkspaceManaged);
  const isCompactLayout = Boolean(workspaceMeta?.isNarrowPane);

  // Stable OPFS temp session ID keyed to workspace instance when hosted in /workspace
  const sessionIdRef = useRef<string>(
    workspaceMeta?.instanceId ??
      `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );
  if (workspaceMeta?.instanceId) {
    sessionIdRef.current = workspaceMeta.instanceId;
  }

  const [capabilities, setCapabilities] = useState<BrowserCapabilities | null>(null);
  const [opfsActive, setOpfsActive] = useState<boolean>(false);

  const [items, setItems] = useWorkspaceScopedState<QueueItem[]>('ic_items', []);
  const itemsRef = useRef<QueueItem[]>([]);
  itemsRef.current = items;

  const [manualAaeLinks, setManualAaeLinks] = useWorkspaceScopedState<Record<string, string>>(
    'ic_aae_links',
    {}
  );
  const manualAaeLinksRef = useRef<Record<string, string>>({});
  manualAaeLinksRef.current = manualAaeLinks;

  const [settings, setSettings] = useWorkspaceScopedState<ConversionSettings>(
    'ic_settings',
    DEFAULT_CONVERSION_SETTINGS
  );
  const [concurrency, setConcurrency] = useWorkspaceScopedState<number>('ic_concurrency', 2);
  const [lowMemoryMode, setLowMemoryMode] = useWorkspaceScopedState<boolean>('ic_low_memory', true);
  const [preserveFolderStructure, setPreserveFolderStructure] = useWorkspaceScopedState<boolean>(
    'ic_preserve_folders',
    true
  );
  const [deduplicateByContent, setDeduplicateByContent] = useState<boolean>(true);
  const [zipSplitMb, setZipSplitMb] = useState<number>(350);

  // Queue filters, search, sorting, view mode, mobile panel
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<QueueFilter>('all');
  const [sortBy, setSortBy] = useState<SortField>('order');
  const [viewMode, setViewMode] = useState<QueueViewMode>('table');
  const [mobilePanel, setMobilePanel] = useState<'queue' | 'settings'>('queue');

  // Ingestion & Conversion Execution State
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [ingestionProgress, setIngestionProgress] = useState<IngestionProgress | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [lastBatchDurationMs, setLastBatchDurationMs] = useState<number>(0);

  // Direct Folder Save State
  const [directDiskDirHandle, setDirectDiskDirHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [diskCollisionPolicy, setDiskCollisionPolicy] =
    useState<DiskCollisionPolicy>('rename');
  const [zipProgress, setZipProgress] = useState<{
    current: number;
    total: number;
    partIndex: number;
  } | null>(null);

  // Modals
  const [compareItem, setCompareItem] = useState<QueueItem | null>(null);
  const [overrideItem, setOverrideItem] = useState<QueueItem | null>(null);
  const [aaeInspectItem, setAaeInspectItem] = useState<QueueItem | null>(null);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [summaryReport, setSummaryReport] = useState<ConversionSummaryReport | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // Refs for inputs & cancellation
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const pauseRef = useRef(false);
  const cancelRef = useRef(false);

  // Register adapters, probe actual browser capabilities + OPFS & sweep orphaned sessions on mount
  useEffect(() => {
    let mounted = true;
    const sessionId = sessionIdRef.current;
    registerImageConverterAdapters();
    void processingEngine.warmupCapabilities();
    const activeIds = new Set<string>([
      sessionId,
      ...workspaceStore.getSnapshot().tabs.map(t => t.instanceId),
    ]);
    void sharedAssetStore.sweepOrphanedOpfsSessions(activeIds);

    async function init() {
      const [caps, opfsOk] = await Promise.all([
        detectBrowserCapabilities(),
        isOpfsWritable(),
      ]);
      if (!mounted) return;
      setCapabilities(caps);
      setOpfsActive(opfsOk);
      if (!isWorkspaceManaged) {
        setConcurrency(caps.recommendedConcurrency);
        setLowMemoryMode(caps.recommendedLowMemoryMode);
        processingEngine.setPreferences({
          lowMemoryMode: caps.recommendedLowMemoryMode,
          concurrencyLimit: caps.recommendedConcurrency,
        });
      }
      // Adjust default ZIP chunk split safely on mobile/low-RAM devices
      if (caps.recommendedLowMemoryMode) {
        setZipSplitMb(150);
      }
      // Adjust default output format if for any reason JPEG failed probe
      if (!caps.encoders.jpg && caps.encoders.png) {
        setSettings(prev => ({ ...prev, outputFormat: 'png' }));
      }
    }

    init();

    return () => {
      mounted = false;
      // Standalone unmount cleans up completely; Workspace tab unmount preserves state & active jobs until tab close
      if (!isWorkspaceManaged) {
        cancelRef.current = true;
        processingEngine.cancelOwnerJobs(sessionId, 'Image Converter unmounted');
        disposeSharedImageWorkerPool();
        revokeAllTrackedObjectUrls();
        void sharedAssetStore.clearSession(sessionId);
        void cleanupOpfsSession(sessionId);
      }
    };
  }, [isWorkspaceManaged]);

  useEffect(() => {
    processingEngine.setPreferences({
      lowMemoryMode,
      concurrencyLimit: concurrency,
    });
  }, [lowMemoryMode, concurrency]);

  // Periodic UI timer while batch runs for live ETA/elapsed clock
  useEffect(() => {
    setHeavyWorkload('image-converter', isRunning);
    return () => {
      setHeavyWorkload('image-converter', false);
    };
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => setNowTick(Date.now()), 300);
    return () => clearInterval(id);
  }, [isRunning]);

  // Set webkitdirectory safely via DOM ref (avoids TS JSX warning cleanly)
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  const allItemsById = useMemo(() => new Map(items.map(i => [i.id, i])), [items]);

  const handleIngestRawFiles = useCallback(
    async (rawFiles: DiscoveredRawFile[]) => {
      if (rawFiles.length === 0) return;

      setIngestionProgress({ processed: 0, total: rawFiles.length, currentName: 'Scanning headers...' });
      try {
        const result = await ingestDiscoveredFiles({
          rawFiles,
          existingItems: itemsRef.current,
          deduplicateByContent,
          onProgress: p => setIngestionProgress(p),
        });

        setItems(prev => {
          const combined = [...prev, ...result.addedItems];
          return resolveAaeMatches(combined, manualAaeLinksRef.current);
        });

        const aaeCount = result.addedItems.filter(
          i => i.detection.detectedFormat === 'aae'
        ).length;
        const imgCount = result.addedItems.length - aaeCount;

        toast({
          title: `Imported ${result.addedItems.length} file${result.addedItems.length === 1 ? '' : 's'}`,
          description: [
            imgCount > 0 ? `${imgCount} image${imgCount === 1 ? '' : 's'}` : null,
            aaeCount > 0 ? `${aaeCount} Apple AAE sidecar${aaeCount === 1 ? '' : 's'}` : null,
            result.duplicateSkippedCount > 0
              ? `${result.duplicateSkippedCount} duplicate${result.duplicateSkippedCount === 1 ? '' : 's'} skipped`
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
          variant: 'success',
        });
      } catch (err) {
        toast({
          title: 'Import Error',
          description: err instanceof Error ? err.message : 'Failed to read selected files.',
          variant: 'error',
        });
      } finally {
        setIngestionProgress(null);
      }
    },
    [deduplicateByContent, toast]
  );

  useIncomingToolHandoff('image-converter', handoff => {
    const incoming = [...handoff.files, ...handoff.companionFiles];
    if (incoming.length === 0) return;
    void handleIngestRawFiles(
      incoming.map(file => ({
        file,
        relativePath: file.name,
      }))
    );
  });

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (isRunning) return;
    const rawFiles = await extractFilesFromDataTransfer(e.dataTransfer);
    await handleIngestRawFiles(rawFiles);
  };

  const handlePickDirectoryNative = async () => {
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (!picker) {
      folderInputRef.current?.click();
      return;
    }

    try {
      const handle = await picker({ mode: 'read' });
      const rawFiles = await extractFilesFromDirectoryHandle(handle);
      await handleIngestRawFiles(rawFiles);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        toast({
          title: 'Folder Selection Cancelled or Failed',
          description:
            err instanceof Error ? err.message : 'Falling back to standard folder picker.',
          variant: 'warning',
        });
      }
    }
  };

  const handleChooseDirectOutputDir = async () => {
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (!picker) {
      toast({
        title: 'Direct Folder Write Unsupported',
        description:
          'Your browser does not support File System Access API. Use ZIP download or individual saves instead.',
        variant: 'info',
      });
      return;
    }

    try {
      const handle = await picker({ mode: 'readwrite' });
      setDirectDiskDirHandle(handle);
      toast({
        title: 'Direct Output Folder Connected',
        description: `Converted files will stream directly to "${handle.name}" without buffering in RAM.`,
        variant: 'success',
      });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        toast({
          title: 'Could Not Open Output Folder',
          description: err instanceof Error ? err.message : 'Write permission denied.',
          variant: 'error',
        });
      }
    }
  };

  // Manual AAE linking
  const handleLinkManualOriginal = (aaeId: string, originalImageId: string | null) => {
    setManualAaeLinks(prev => {
      const next = { ...prev };
      if (originalImageId) {
        next[aaeId] = originalImageId;
      } else {
        delete next[aaeId];
      }
      setItems(curr => resolveAaeMatches(curr, next));
      return next;
    });
  };

  const handleExportAllAaeJson = () => {
    const aaeOnly = items.filter(i => i.detection.detectedFormat === 'aae');
    if (aaeOnly.length === 0) return;
    const json = buildAaeMetadataExportJson(aaeOnly, items);
    triggerBrowserBlobDownload(
      new Blob([json], { type: 'application/json' }),
      `n1-aae-sidecars-${Date.now()}.json`
    );
  };

  // Queue mutation handlers
  const handleToggleSelect = (id: string) => {
    setItems(prev => prev.map(it => (it.id === id ? { ...it, selected: !it.selected } : it)));
  };

  const handleSkipToggle = (id: string) => {
    setItems(prev =>
      prev.map(it => {
        if (it.id !== id) return it;
        if (it.status === 'skipped') return { ...it, status: 'pending' };
        if (it.status === 'pending' || it.status === 'failed') return { ...it, status: 'skipped' };
        return it;
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    const target = itemsRef.current.find(i => i.id === id);
    if (target?.opfsKey) {
      deleteOpfsEntry(sessionIdRef.current, target.opfsKey);
    }
    setItems(prev => {
      const next = prev.filter(it => it.id !== id);
      return resolveAaeMatches(next, manualAaeLinksRef.current);
    });
  };

  const handleClearQueue = () => {
    if (isRunning) return;
    revokeAllTrackedObjectUrls();
    cleanupOpfsSession(sessionIdRef.current);
    setItems([]);
    setManualAaeLinks({});
    setSummaryReport(null);
  };

  const handleRemoveSelected = () => {
    if (isRunning) return;
    setItems(prev => {
      for (const it of prev) {
        if (it.selected && it.opfsKey) {
          deleteOpfsEntry(sessionIdRef.current, it.opfsKey);
        }
      }
      const next = prev.filter(it => !it.selected);
      return resolveAaeMatches(next, manualAaeLinksRef.current);
    });
  };

  const handleSelectByExtension = (ext: string) => {
    const lower = ext.toLowerCase();
    setItems(prev =>
      prev.map(it => {
        const matches =
          lower === 'all'
            ? true
            : lower === 'none'
            ? false
            : it.detection.detectedFormat === lower || it.detection.claimedExtension === lower;
        return { ...it, selected: matches };
      })
    );
  };

  // Filtered & sorted list
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter(it => {
      if (q) {
        const matchName = it.name.toLowerCase().includes(q);
        const matchPath = it.relativePath.toLowerCase().includes(q);
        if (!matchName && !matchPath) return false;
      }

      switch (activeFilter) {
        case 'convertible':
          return isConvertibleImageFormat(it.detection.detectedFormat);
        case 'heic':
          return (
            it.detection.detectedFormat === 'heic' ||
            it.detection.detectedFormat === 'heif'
          );
        case 'aae-all':
          return it.detection.detectedFormat === 'aae';
        case 'aae-unmatched':
          return (
            it.detection.detectedFormat === 'aae' &&
            it.aaeMatch?.status !== 'Original image matched'
          );
        case 'animated':
          return it.detection.isAnimated;
        case 'completed':
          return it.status === 'completed';
        case 'failed':
          return it.status === 'failed';
        default:
          return true;
      }
    });

    if (sortBy === 'order') return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'format') {
        return a.detection.detectedFormat.localeCompare(b.detection.detectedFormat);
      }
      return a.status.localeCompare(b.status);
    });
  }, [items, searchQuery, activeFilter, sortBy]);

  const extensionOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      const f = it.detection.detectedFormat;
      counts.set(f, (counts.get(f) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [items]);

  // Core Batch Conversion Runner
  const executeBatchQueue = async (targetIds?: Set<string>) => {
    if (isRunning) return;

    const currentSnapshot = itemsRef.current;
    const queuedJobs = currentSnapshot.filter(it => {
      if (targetIds && !targetIds.has(it.id)) return false;
      if (!isConvertibleImageFormat(it.detection.detectedFormat)) return false;
      if (it.status === 'skipped') return false;
      if (!targetIds && it.status === 'completed') return false;
      return true;
    });

    if (queuedJobs.length === 0) {
      toast({
        title: 'Nothing Left to Convert',
        description:
          'All valid images are already converted or skipped (AAE sidecars are never converted directly).',
        variant: 'info',
      });
      return;
    }

    // Reset target jobs back to pending before start
    const jobIdSet = new Set(queuedJobs.map(j => j.id));
    setItems(prev =>
      prev.map(it =>
        jobIdSet.has(it.id)
          ? { ...it, status: 'pending', progress: 0, error: undefined }
          : it
      )
    );

    pauseRef.current = false;
    cancelRef.current = false;
    setIsPaused(false);
    setIsRunning(true);
    registerImageConverterAdapters();
    const runStartMs = Date.now();
    setStartedAt(runStartMs);

    const activeConcurrency = lowMemoryMode ? 1 : Math.max(1, concurrency);
    processingEngine.setPreferences({
      lowMemoryMode,
      concurrencyLimit: activeConcurrency,
    });
    const totalConvertibleDigits = String(
      settings.sequentialStart + queuedJobs.length
    ).length;

    const usedZipNames = new Set<string>();

    // Assign stable deterministic sequential indices upfront
    const seqIndexById = new Map<string, number>();
    queuedJobs.forEach((job, idx) => {
      seqIndexById.set(job.id, settings.sequentialStart + idx);
    });

    const jobTasks = queuedJobs.map((jobStub, idx) => {
      const liveItem = itemsRef.current.find(i => i.id === jobStub.id) || jobStub;
      if (liveItem.status === 'skipped') {
        return Promise.resolve();
      }

      const effectiveSettings = mergeItemSettings(settings, liveItem);
      const linkedAae =
        liveItem.linkedAaeIds && liveItem.linkedAaeIds.length > 0
          ? itemsRef.current.find(i => i.id === liveItem.linkedAaeIds![0])
          : undefined;

      const { job, promise } = processingEngine.submitJob<
        { maxWorkers?: number },
        ImageConvertAdapterInput,
        Awaited<ReturnType<typeof imageBatchConvertAdapter.run>>
      >({
        operationId: 'image.batch.convert',
        ownerId: sessionIdRef.current,
        labelSafe: `Convert image -> ${effectiveSettings.outputFormat.toUpperCase()}`,
        priority: queuedJobs.length === 1 ? 'foreground' : 'batch',
        estimatedMemoryBytes: Math.max(8 * 1024 * 1024, liveItem.file.size * 6),
        config: { maxWorkers: activeConcurrency },
        input: {
          jobId: liveItem.id,
          file: liveItem.file,
          sourceFormat: liveItem.detection.detectedFormat,
          settings: effectiveSettings,
          nativeHeicSupported: Boolean(capabilities?.nativeDecoders.heic),
          aaeData: linkedAae?.aaeData,
          knownDimensions: liveItem.dimensions,
          onStageProgress: (stage, progress, sourceDims) => {
            setItems(prev =>
              prev.map(it =>
                it.id === liveItem.id
                  ? {
                      ...it,
                      status: stage,
                      progress,
                      dimensions: sourceDims || it.dimensions,
                    }
                  : it
              )
            );
          },
        },
      });

      return promise
        .then(async out => {
          if (cancelRef.current) return;

          const seqNum = seqIndexById.get(liveItem.id) || idx + 1;
          const { filename, relativeOutputPath } = buildOutputFilename({
            item: liveItem,
            settings: effectiveSettings,
            sequentialIndex: seqNum,
            totalDigits: totalConvertibleDigits,
          });

          const uniqueRelPath = resolvePathSafely(
            preserveFolderStructure ? relativeOutputPath : filename,
            usedZipNames
          );
          const uniqueFileName = uniqueRelPath.split('/').pop() || filename;

          let opfsKey: string | undefined;
          let outputBlob: Blob | undefined;
          let writtenDirect = false;

          if (directDiskDirHandle) {
            const diskRes = await writeBlobToDirectoryHandle({
              rootDir: directDiskDirHandle,
              relativeOutputPath: uniqueRelPath,
              preserveFolderStructure,
              blob: out.blob,
              collisionPolicy: diskCollisionPolicy,
            });
            writtenDirect = !diskRes.skipped;
          }

          if (opfsActive) {
            const key = `${liveItem.id}.${effectiveSettings.outputFormat}`;
            const saved = await writeBlobToOpfs(sessionIdRef.current, key, out.blob);
            if (saved) {
              opfsKey = key;
            } else {
              outputBlob = out.blob;
            }
          } else if (!writtenDirect) {
            outputBlob = out.blob;
          } else if (!lowMemoryMode) {
            outputBlob = out.blob;
          }

          // Register lightweight shared asset reference so N1 Activity / Lens / Clipboard can inspect outputs without re-uploading
          try {
            const ref = await sharedAssetStore.acquireFromBlob({
              blob: out.blob,
              filename: uniqueFileName,
              mimeType: out.outputMime,
              ownerId: job.ownerId,
              sessionId: sessionIdRef.current,
              retention: 'temporary',
            });
            processingEngine.attachOutputAssets(job.id, [ref.id], job.attemptId);
          } catch {
            // Non-fatal output asset indexing failure
          }

          setItems(prev =>
            prev.map(it =>
              it.id === liveItem.id
                ? {
                    ...it,
                    status: 'completed',
                    progress: 100,
                    dimensions: out.sourceDimensions,
                    outputDimensions: out.outputDimensions,
                    outputName: uniqueFileName,
                    outputRelativePath: uniqueRelPath,
                    outputFormat: effectiveSettings.outputFormat,
                    outputMime: out.outputMime,
                    outputSize: out.blob.size,
                    processingMs: out.processingMs,
                    metadataPreserved: out.metadataPreserved,
                    gpsStripped: out.gpsStripped,
                    experimentalAaeApplied: out.experimentalAaeApplied,
                    experimentalAaeNote: out.experimentalAaeNote,
                    opfsKey,
                    outputBlob,
                  }
                : it
            )
          );
        })
        .catch(err => {
          if (cancelRef.current) return;
          const errorMessage =
            err instanceof Error ? err.message : 'Unexpected conversion error.';
          setItems(prev =>
            prev.map(it =>
              it.id === liveItem.id
                ? {
                    ...it,
                    status: 'failed',
                    progress: 0,
                    error: errorMessage,
                  }
                : it
            )
          );
        });
    });

    await Promise.all(jobTasks);

    const totalMs = Math.max(1, Date.now() - runStartMs);
    setLastBatchDurationMs(totalMs);
    setIsRunning(false);
    setIsPaused(false);

    if (!cancelRef.current) {
      const storageBackend = directDiskDirHandle
        ? 'direct-disk'
        : opfsActive
        ? 'opfs'
        : 'memory';
      const report = buildConversionSummaryReport({
        items: itemsRef.current,
        totalProcessingDurationMs: totalMs,
        lowMemoryModeUsed: lowMemoryMode,
        storageBackend,
      });
      setSummaryReport(report);
      setSummaryModalOpen(true);
    }
  };

  const resolvePathSafely = (candidate: string, usedSet: Set<string>): string => {
    const clean = candidate.replace(/\\/g, '/');
    if (!usedSet.has(clean.toLowerCase())) {
      usedSet.add(clean.toLowerCase());
      return clean;
    }
    const slash = clean.lastIndexOf('/');
    const dir = slash >= 0 ? clean.slice(0, slash + 1) : '';
    const file = slash >= 0 ? clean.slice(slash + 1) : clean;
    const dot = file.lastIndexOf('.');
    const stem = dot > 0 ? file.slice(0, dot) : file;
    const ext = dot > 0 ? file.slice(dot) : '';
    let n = 1;
    while (n < 100000) {
      const attempt = `${dir}${stem} (${n})${ext}`;
      if (!usedSet.has(attempt.toLowerCase())) {
        usedSet.add(attempt.toLowerCase());
        return attempt;
      }
      n++;
    }
    return `${dir}${stem}_${Date.now()}${ext}`;
  };

  const handleTogglePause = () => {
    pauseRef.current = !pauseRef.current;
    setIsPaused(pauseRef.current);
    if (pauseRef.current) {
      processingEngine.pauseOwner(sessionIdRef.current);
    } else {
      processingEngine.resumeOwner(sessionIdRef.current);
    }
  };

  const handleCancelBatch = () => {
    cancelRef.current = true;
    pauseRef.current = false;
    setIsPaused(false);
    processingEngine.cancelOwnerJobs(sessionIdRef.current, 'Cancelled by user');
    disposeSharedImageWorkerPool();
    setIsRunning(false);
    setItems(prev =>
      prev.map(it =>
        it.status === 'decoding' || it.status === 'converting'
          ? { ...it, status: 'pending', progress: 0 }
          : it
      )
    );
    toast({
      title: 'Batch Cancelled',
      description: 'Active worker tasks were terminated cleanly.',
      variant: 'warning',
    });
  };

  const handleRetryFailed = () => {
    const failedIds = new Set(items.filter(i => i.status === 'failed').map(i => i.id));
    if (failedIds.size > 0) {
      executeBatchQueue(failedIds);
    }
  };

  const handleDownloadZip = async (onlySelected: boolean) => {
    const targets = items.filter(
      it => it.status === 'completed' && (!onlySelected || it.selected)
    );
    if (targets.length === 0) {
      toast({
        title: 'No Converted Files Selected',
        description: 'Convert at least one image first before exporting.',
        variant: 'info',
      });
      return;
    }

    if (onlySelected && targets.length === 1) {
      await downloadSingleConvertedItem(targets[0]!, sessionIdRef.current);
      return;
    }

    setZipProgress({ current: 0, total: targets.length, partIndex: 1 });
    try {
      const report = buildConversionSummaryReport({
        items,
        totalProcessingDurationMs: lastBatchDurationMs || (startedAt ? Date.now() - startedAt : 0),
        lowMemoryModeUsed: lowMemoryMode,
        storageBackend: directDiskDirHandle ? 'direct-disk' : opfsActive ? 'opfs' : 'memory',
      });

      const { promise: zipPromise } = processingEngine.submitJob<
        Record<string, never>,
        ZipBuildAdapterInput,
        Awaited<ReturnType<typeof archiveZipBuildAdapter.run>>
      >({
        operationId: 'archive.zip.build',
        ownerId: sessionIdRef.current,
        priority: 'foreground',
        config: {},
        input: {
          items: targets,
          sessionId: sessionIdRef.current,
          preserveFolderStructure,
          splitThresholdBytes: zipSplitMb * 1024 * 1024,
          summaryReport: report,
          onArchiveProgress: (current, total, partIndex) =>
            setZipProgress({ current, total, partIndex }),
        },
      });
      const archives = await zipPromise;

      for (let i = 0; i < archives.length; i++) {
        const arc = archives[i]!;
        triggerBrowserBlobDownload(arc.blob, arc.filename);
        if (archives.length > 1 && i < archives.length - 1) {
          await new Promise(r => setTimeout(r, 350));
        }
      }

      toast({
        title:
          archives.length > 1
            ? `Exported ${archives.length} Split ZIP Volumes`
            : 'ZIP Archive Downloaded',
        description: `${targets.length} converted file${targets.length === 1 ? '' : 's'} packaged cleanly.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'ZIP Export Failed',
        description: err instanceof Error ? err.message : 'Unable to stream ZIP archive.',
        variant: 'error',
      });
    } finally {
      setZipProgress(null);
    }
  };

  const handleSaveSelectedToDirectoryNow = async () => {
    let dir = directDiskDirHandle;
    if (!dir) {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (!picker) return;
      try {
        dir = await picker({ mode: 'readwrite' });
        setDirectDiskDirHandle(dir);
      } catch {
        return;
      }
    }

    const targets = items.filter(i => i.status === 'completed');
    if (targets.length === 0) return;

    let written = 0;
    let skipped = 0;
    for (const item of targets) {
      const blob = await getConvertedBlobForItem(item, sessionIdRef.current);
      if (!blob) continue;
      const res = await writeBlobToDirectoryHandle({
        rootDir: dir,
        relativeOutputPath: item.outputRelativePath || item.outputName || `${item.id}.jpg`,
        preserveFolderStructure,
        blob,
        collisionPolicy: diskCollisionPolicy,
      });
      if (res.skipped) skipped++;
      else written++;
    }

    toast({
      title: 'Saved to Local Folder',
      description: `${written} file${written === 1 ? '' : 's'} written${
        skipped > 0 ? `, ${skipped} existing skipped` : ''
      } inside "${dir.name}".`,
      variant: 'success',
    });
  };

  const stats = useMemo(
    () => calculateBatchStats(items, startedAt, nowTick, isRunning, isPaused),
    [items, startedAt, nowTick, isRunning, isPaused]
  );

  const aaeCounts = useMemo(() => {
    let total = 0;
    let unmatched = 0;
    let ambiguous = 0;
    for (const it of items) {
      if (it.detection.detectedFormat === 'aae') {
        total++;
        if (it.aaeMatch?.status === 'Original image missing') unmatched++;
        if (it.aaeMatch?.status === 'Ambiguous original match') ambiguous++;
      }
    }
    return { total, unmatched, ambiguous };
  }, [items]);

  const completedCount = stats.completedCount;
  const pendingCount = items.filter(
    i => i.status === 'pending' && isConvertibleImageFormat(i.detection.detectedFormat)
  ).length;
  const donePct =
    stats.totalConvertible > 0
      ? Math.round(
          ((stats.completedCount + stats.failedCount + stats.skippedCount) /
            stats.totalConvertible) *
            100
        )
      : 0;

  return (
    <div className={`space-y-5 ${items.length > 0 ? 'pb-24 lg:pb-6' : 'pb-4'}`}>
      {/* Hidden native pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".heic,.heif,.jpg,.jpeg,.png,.webp,.bmp,.avif,.tif,.tiff,.gif,.aae,image/*"
        onChange={e => {
          if (e.target.files) {
            handleIngestRawFiles(normalizeFileList(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={e => {
          if (e.target.files) {
            handleIngestRawFiles(normalizeFileList(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* ── Capability & Storage Strip ── */}
      <div className="rounded-xl border border-n1-border-subtle bg-n1-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-n1-text-secondary">Detected Codecs:</span>
          {(['jpg', 'png', 'webp', 'avif', 'bmp'] as const).map(fmt => {
            const ok = capabilities ? capabilities.encoders[fmt] : fmt !== 'avif';
            return (
              <span
                key={fmt}
                className={`px-1.5 py-0.5 rounded font-mono border ${
                  ok
                    ? 'bg-n1-success-soft border-n1-success-border text-n1-success-text'
                    : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-muted'
                }`}
              >
                {fmt.toUpperCase()} {ok ? '✓' : '—'}
              </span>
            );
          })}
          <span className="px-1.5 py-0.5 rounded font-mono bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text">
            HEIC/HEIF · {capabilities?.nativeDecoders.heic ? 'Native' : 'libheif WASM/JS'}
          </span>
          <span className="px-1.5 py-0.5 rounded font-mono bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary">
            Cache: {opfsActive ? 'OPFS Disk' : 'Memory Blob'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              const filesToSend = items.map(i => i.file).filter(Boolean);
              if (filesToSend.length > 0) {
                const res = await handoffStore.dispatchToTool({
                  sourceOwner: 'image-converter',
                  targetSlug: IMAGE_STUDIO_TARGET,
                  kind: filesToSend.length === 1 ? 'file' : 'files',
                  title: 'Image Converter Batch',
                  files: filesToSend,
                  mode: 'standalone',
                });
                if (res.ok) {
                  router.push('/studio/image');
                  return;
                }
              }
              router.push('/studio/image');
            }}
            className="text-xs font-semibold text-n1-tools hover:underline cursor-pointer"
          >
            Open Full Image Studio →
          </button>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="text-xs font-semibold text-n1-accent-text hover:underline"
          >
            Usage &amp; Apple AAE Guide →
          </button>
        </div>
      </div>

      {/* ── Drag & Drop / Folder Ingestion Zone ── */}
      <div
        onDragOver={e => {
          e.preventDefault();
          if (!isRunning) setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed transition-colors ${
          isDraggingOver
            ? 'border-n1-purple bg-n1-purple/10'
            : 'border-n1-border bg-n1-surface/70 hover:border-n1-purple/50'
        } ${items.length === 0 ? 'p-8 sm:p-12 text-center' : 'p-4'}`}
      >
        {items.length === 0 ? (
          <div className="max-w-xl mx-auto space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-n1-surface-raised border border-n1-border flex items-center justify-center text-n1-purple-light">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.75}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-n1-text-primary">
                Drop Images, Folders, or USB Pendrive Directories Here
              </h2>
              <p className="text-xs text-n1-text-secondary mt-1.5 leading-relaxed">
                Supports HEIC, HEIF, JPG, JPEG, PNG, WebP, BMP, AVIF, TIFF, GIF, and Apple Photos. Select the original photos too: an AAE file contains edit instructions and needs its matching photo. Everything converts and cleans EXIF metadata locally in your browser.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Button
                variant="primary"
                size="md"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRunning}
              >
                Select Files
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => folderInputRef.current?.click()}
                disabled={isRunning}
              >
                Select Folder
              </Button>
              {capabilities?.fileSystemAccessSupported && (
                <Button
                  variant="outline"
                  size="md"
                  onClick={handlePickDirectoryNative}
                  disabled={isRunning}
                >
                  Open Pendrive / Disk Folder
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-n1-text-secondary">
              <span className="font-semibold text-n1-text-primary">Add more files or folders:</span>{' '}
              Drag &amp; drop anytime while idle ({items.length} queued)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRunning}
              >
                + Add Files
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => folderInputRef.current?.click()}
                disabled={isRunning}
              >
                + Add Folder
              </Button>
              {capabilities?.fileSystemAccessSupported && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handlePickDirectoryNative}
                  disabled={isRunning}
                >
                  + USB / Directory
                </Button>
              )}
            </div>
          </div>
        )}

        {ingestionProgress && (
          <div className="mt-4 max-w-md mx-auto">
            <ProgressBar
              value={ingestionProgress.processed}
              max={Math.max(1, ingestionProgress.total)}
              size="sm"
              label={`Inspecting signatures (${ingestionProgress.processed} / ${ingestionProgress.total}): ${ingestionProgress.currentName}`}
            />
          </div>
        )}
      </div>

      {/* Non-OPFS practical browser notice for massive batches */}
      {!opfsActive && items.length >= 100 && !directDiskDirHandle && (
        <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            This browser context does not expose writable OPFS disk cache. For batches of 100–1,000 high-resolution images, enable Low-Memory Mode or attach a direct output folder (Chrome/Edge) to prevent tab memory exhaustion.
          </span>
          {capabilities?.fileSystemAccessSupported && (
            <Button variant="secondary" size="sm" onClick={handleChooseDirectOutputDir}>
              Attach Output Folder
            </Button>
          )}
        </div>
      )}

      {/* AAE Status Alert Strip */}
      {aaeCounts.total > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-n1-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold" size="sm">
              {aaeCounts.total} Apple AAE Sidecar{aaeCounts.total === 1 ? '' : 's'}
            </Badge>
            <span className="text-n1-text-secondary">
              {aaeCounts.total - aaeCounts.unmatched - aaeCounts.ambiguous} matched ·{' '}
              {aaeCounts.unmatched} missing original · {aaeCounts.ambiguous} ambiguous
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {aaeCounts.unmatched + aaeCounts.ambiguous > 0 && (
              <button
                type="button"
                onClick={() =>
                  setActiveFilter(prev => (prev === 'aae-unmatched' ? 'all' : 'aae-unmatched'))
                }
                className="px-2.5 py-1 rounded-lg border border-n1-warning-border text-n1-warning-text hover:bg-n1-warning-soft font-medium"
              >
                {activeFilter === 'aae-unmatched'
                  ? 'Show All Files'
                  : 'Isolate Unmatched / Ambiguous AAE'}
              </button>
            )}
            <button
              type="button"
              onClick={handleExportAllAaeJson}
              className="px-2.5 py-1 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary hover:border-n1-purple font-medium"
            >
              Export AAE Metadata JSON
            </button>
          </div>
        </div>
      )}

      {/* Mobile / Narrow-Pane View Switcher (Queue vs Settings) */}
      {items.length > 0 && (
        <div
          className={`${
            isCompactLayout ? 'grid' : 'lg:hidden grid'
          } grid-cols-2 gap-1 p-1 rounded-xl border border-n1-border bg-n1-surface`}
        >
          <button
            type="button"
            onClick={() => setMobilePanel('queue')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold ${
              mobilePanel === 'queue'
                ? 'bg-n1-purple text-white'
                : 'text-n1-text-secondary'
            }`}
          >
            File Queue ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('settings')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold ${
              mobilePanel === 'settings'
                ? 'bg-n1-purple text-white'
                : 'text-n1-text-secondary'
            }`}
          >
            Settings ({settings.outputFormat.toUpperCase()})
          </button>
        </div>
      )}

      {/* ── Main Two-Column Studio Workbench (Stacks cleanly inside narrow split panes) ── */}
      {items.length > 0 && (
        <div
          className={
            isCompactLayout
              ? 'grid grid-cols-1 gap-4 items-start'
              : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
          }
        >
          {/* Left 8 Cols: Queue Filters + Virtualized File List + Progress + Actions */}
          <div
            className={
              isCompactLayout
                ? `space-y-3 min-w-0 ${mobilePanel === 'settings' ? 'hidden' : 'block'}`
                : `lg:col-span-8 space-y-3 min-w-0 ${mobilePanel === 'settings' ? 'hidden lg:block' : 'block'}`
            }
          >
            {/* Queue Controls Bar */}
            <div className="rounded-xl border border-n1-border bg-n1-surface p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search filename or folder path..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary placeholder:text-n1-text-muted focus:outline-none focus:border-n1-purple"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Select files by extension"
                    value=""
                    onChange={e => {
                      if (e.target.value) handleSelectByExtension(e.target.value);
                    }}
                    className="px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary"
                  >
                    <option value="">Select by...</option>
                    <option value="all">Select All ({items.length})</option>
                    <option value="none">Deselect All</option>
                    {extensionOptions.map(([fmt, cnt]) => (
                      <option key={fmt} value={fmt}>
                        All .{fmt.toUpperCase()} ({cnt})
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sort files"
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as SortField)}
                    className="px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary"
                  >
                    <option value="order">Sort: Import Order</option>
                    <option value="name">Sort: Name (A–Z)</option>
                    <option value="size">Sort: Size (Largest)</option>
                    <option value="format">Sort: Format</option>
                    <option value="status">Sort: Status</option>
                  </select>

                  {/* View Mode Switch */}
                  <div className="inline-flex rounded-lg border border-n1-border bg-n1-surface-raised p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`px-2 py-1 rounded text-xs font-medium ${
                        viewMode === 'table'
                          ? 'bg-n1-purple text-white'
                          : 'text-n1-text-secondary'
                      }`}
                    >
                      List
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('gallery')}
                      className={`px-2 py-1 rounded text-xs font-medium ${
                        viewMode === 'gallery'
                          ? 'bg-n1-purple text-white'
                          : 'text-n1-text-secondary'
                      }`}
                    >
                      Grid
                    </button>
                  </div>
                </div>
              </div>

              {/* Filter Chips & Destructive Queue Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-n1-border-subtle">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(
                    [
                      ['all', `All (${items.length})`],
                      ['convertible', `Convertible (${stats.totalConvertible})`],
                      ['heic', 'HEIC/HEIF'],
                      ['aae-all', `AAE (${aaeCounts.total})`],
                      ['aae-unmatched', 'Unmatched AAE'],
                      ['animated', 'Animated'],
                      ['completed', `Done (${completedCount})`],
                      ['failed', `Failed (${stats.failedCount})`],
                    ] as Array<[QueueFilter, string]>
                  ).map(([fId, label]) => (
                    <button
                      key={fId}
                      type="button"
                      onClick={() => setActiveFilter(fId)}
                      className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                        activeFilter === fId
                          ? 'border-n1-purple bg-n1-purple/15 text-n1-purple-light'
                          : 'border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    disabled={isRunning || !items.some(i => i.selected)}
                    onClick={handleRemoveSelected}
                    className="px-2 py-1 rounded border border-n1-border-subtle text-n1-text-secondary hover:text-red-400 disabled:opacity-40"
                  >
                    Remove Selected
                  </button>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleClearQueue}
                    className="px-2 py-1 rounded border border-n1-border-subtle text-n1-text-secondary hover:text-red-400 disabled:opacity-40"
                  >
                    Clear Queue
                  </button>
                </div>
              </div>
            </div>

            {/* Virtualized List/Gallery */}
            <QueueList
              items={filteredItems}
              allItemsById={allItemsById}
              viewMode={viewMode}
              lowMemoryMode={lowMemoryMode}
              nativeHeicSupported={Boolean(capabilities?.nativeDecoders.heic)}
              onToggleSelect={handleToggleSelect}
              onSkipToggle={handleSkipToggle}
              onRetryItem={id => executeBatchQueue(new Set([id]))}
              onRemoveItem={handleRemoveItem}
              onDownloadItem={it => downloadSingleConvertedItem(it, sessionIdRef.current)}
              onOpenCompare={setCompareItem}
              onOpenOverride={setOverrideItem}
              onOpenAaeInspector={setAaeInspectItem}
            />

            {/* Live Batch Progress Bar */}
            {(isRunning || completedCount > 0 || stats.failedCount > 0) && (
              <div className="rounded-xl border border-n1-border bg-n1-surface p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-n1-text-primary">
                    {isRunning
                      ? isPaused
                        ? 'Batch Paused'
                        : `Converting locally (${stats.completedCount + stats.failedCount} / ${stats.totalConvertible})`
                      : `Batch Ready: ${completedCount} converted${
                          stats.failedCount > 0 ? ` · ${stats.failedCount} failed` : ''
                        }${stats.skippedCount > 0 ? ` · ${stats.skippedCount} skipped` : ''}`}
                  </div>
                  <div className="font-mono text-[11px] text-n1-text-secondary flex flex-wrap gap-3">
                    {stats.throughputBytesPerSec > 0 && (
                      <span>{formatBytes(stats.throughputBytesPerSec)}/s</span>
                    )}
                    {stats.estimatedRemainingMs !== null && isRunning && !isPaused && (
                      <span>
                        ETA ~{Math.max(1, Math.ceil(stats.estimatedRemainingMs / 1000))}s
                      </span>
                    )}
                    <span>Elapsed {(stats.elapsedMs / 1000).toFixed(1)}s</span>
                  </div>
                </div>

                <ProgressBar
                  value={donePct}
                  max={100}
                  variant={stats.failedCount > 0 && !isRunning ? 'gold' : 'primary'}
                  size="md"
                />
              </div>
            )}

            {/* Export / Direct Folder & ZIP Download Strip */}
            <div className="rounded-xl border border-n1-border bg-n1-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-n1-text-primary">
                  Export &amp; Batch Actions
                </div>
                {capabilities?.fileSystemAccessSupported && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <select
                      aria-label="Existing file collision policy"
                      value={diskCollisionPolicy}
                      onChange={e =>
                        setDiskCollisionPolicy(e.target.value as DiskCollisionPolicy)
                      }
                      className="px-2 py-1 rounded border border-n1-border bg-n1-surface-raised text-n1-text-secondary"
                    >
                      <option value="rename">If exists on disk: Auto-rename (1)</option>
                      <option value="skip">If exists on disk: Skip</option>
                      <option value="overwrite">If exists on disk: Allow Overwrite</option>
                    </select>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleChooseDirectOutputDir}
                      disabled={isRunning}
                    >
                      {directDiskDirHandle
                        ? `Target Folder: /${directDiskDirHandle.name}`
                        : 'Select Output Folder'}
                    </Button>
                  </div>
                )}
              </div>

              {zipProgress && (
                <ProgressBar
                  value={zipProgress.current}
                  max={Math.max(1, zipProgress.total)}
                  size="sm"
                  label={`Streaming ZIP Part ${zipProgress.partIndex} (${zipProgress.current} / ${zipProgress.total})`}
                />
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {!isRunning ? (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => executeBatchQueue()}
                    disabled={pendingCount === 0}
                  >
                    Convert {pendingCount} Image{pendingCount === 1 ? '' : 's'} →{' '}
                    {settings.outputFormat.toUpperCase()}
                  </Button>
                ) : (
                  <>
                    <Button variant="secondary" size="md" onClick={handleTogglePause}>
                      {isPaused ? 'Resume Batch' : 'Pause Batch'}
                    </Button>
                    <Button variant="danger" size="md" onClick={handleCancelBatch}>
                      Cancel
                    </Button>
                  </>
                )}

                {!isRunning && stats.failedCount > 0 && (
                  <Button variant="secondary" size="md" onClick={handleRetryFailed}>
                    Retry Failed ({stats.failedCount})
                  </Button>
                )}

                {completedCount > 0 && (
                  <>
                    <Button
                      variant="gold"
                      size="md"
                      onClick={() => handleDownloadZip(false)}
                      disabled={Boolean(zipProgress)}
                    >
                      Download All ZIP ({completedCount})
                    </Button>
                    {items.some(i => i.status === 'completed' && i.selected) && (
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => handleDownloadZip(true)}
                        disabled={Boolean(zipProgress)}
                      >
                        Download Selected
                      </Button>
                    )}
                    {capabilities?.fileSystemAccessSupported && (
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={handleSaveSelectedToDirectoryNow}
                      >
                        Save to Folder
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => {
                        const report =
                          summaryReport ||
                          buildConversionSummaryReport({
                            items,
                            totalProcessingDurationMs: lastBatchDurationMs,
                            lowMemoryModeUsed: lowMemoryMode,
                            storageBackend: directDiskDirHandle
                              ? 'direct-disk'
                              : opfsActive
                              ? 'opfs'
                              : 'memory',
                          });
                        setSummaryReport(report);
                        setSummaryModalOpen(true);
                      }}
                    >
                      Summary &amp; Report
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right 4 Cols: Sticky Settings Rail */}
          <div
            className={
              isCompactLayout
                ? `min-w-0 ${mobilePanel === 'queue' ? 'hidden' : 'block'}`
                : `lg:col-span-4 lg:sticky lg:top-24 min-w-0 ${mobilePanel === 'queue' ? 'hidden lg:block' : 'block'}`
            }
          >
            <SettingsSidebar
              settings={settings}
              onChange={setSettings}
              capabilities={capabilities}
              concurrency={concurrency}
              onConcurrencyChange={setConcurrency}
              lowMemoryMode={lowMemoryMode}
              onLowMemoryModeChange={setLowMemoryMode}
              preserveFolderStructure={preserveFolderStructure}
              onPreserveFolderStructureChange={setPreserveFolderStructure}
              deduplicateByContent={deduplicateByContent}
              onDeduplicateByContentChange={setDeduplicateByContent}
              zipSplitMb={zipSplitMb}
              onZipSplitMbChange={setZipSplitMb}
              disabled={isRunning}
            />
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Action Bar (with iOS safe-area support) */}
      {items.length > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-n1-border bg-n1-surface/95 backdrop-blur-md px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-2 shadow-lg">
          <div className="text-xs font-mono text-n1-text-secondary truncate">
            {isRunning
              ? `${stats.completedCount}/${stats.totalConvertible} (${donePct}%)`
              : completedCount > 0
              ? `${completedCount} ready`
              : `${pendingCount} queued`}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isRunning ? (
              <>
                {pendingCount > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => executeBatchQueue()}
                    className="min-h-[40px]"
                  >
                    Convert ({pendingCount})
                  </Button>
                )}
                {completedCount > 0 && (
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => handleDownloadZip(false)}
                    disabled={Boolean(zipProgress)}
                    className="min-h-[40px]"
                  >
                    ZIP ({completedCount})
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button variant="secondary" size="sm" onClick={handleTogglePause} className="min-h-[40px]">
                  {isPaused ? 'Resume' : 'Pause'}
                </Button>
                <Button variant="danger" size="sm" onClick={handleCancelBatch} className="min-h-[40px]">
                  Cancel
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Inspector & Utility Modals */}
      <BeforeAfterModal
        item={compareItem}
        sessionId={sessionIdRef.current}
        nativeHeicSupported={Boolean(capabilities?.nativeDecoders.heic)}
        onClose={() => setCompareItem(null)}
      />

      <AaeInspectorModal
        aaeItem={aaeInspectItem}
        allItems={items}
        onLinkManualOriginal={handleLinkManualOriginal}
        onClose={() => setAaeInspectItem(null)}
      />

      <FileOverrideModal
        item={overrideItem}
        onSave={(itemId: string, override: PerFileSettingsOverride | undefined) =>
          setItems(prev =>
            prev.map(it => (it.id === itemId ? { ...it, overrideSettings: override } : it))
          )
        }
        onClose={() => setOverrideItem(null)}
      />

      <ConversionSummaryModal
        report={summaryReport}
        isOpen={summaryModalOpen}
        onClose={() => setSummaryModalOpen(false)}
      />

      <UsageGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
