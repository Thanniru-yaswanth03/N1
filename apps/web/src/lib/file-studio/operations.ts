import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import {
  buildIntegrityManifest,
  computeIntegrityChecksums,
  exportMappedCopiesZip,
  findExactDuplicates,
  planBatchRename,
  planFileOrganization,
} from './engine';
import type {
  BatchRenameConfig,
  DuplicateScanResult,
  FileChecksumEntry,
  OrganizationStrategy,
  StagedStudioFile,
} from './types';

export const FILE_STUDIO_OPERATION_CATALOG = [
  { id: 'studio.file.batch-rename', title: 'Export Batch-Renamed File Copies (ZIP)', resourceClass: 'cpu-intensive' },
  { id: 'studio.file.archive-zip', title: 'Build Safe ZIP Archive', resourceClass: 'memory-intensive' },
  { id: 'studio.file.find-duplicates', title: 'Find Exact Byte + SHA-256 Duplicates', resourceClass: 'cpu-intensive' },
  { id: 'studio.file.checksum-manifest', title: 'Compute Streaming SHA-256/512 Manifest', resourceClass: 'cpu-intensive' },
  { id: 'studio.file.organize-zip', title: 'Export Organized Folder Copies (ZIP)', resourceClass: 'memory-intensive' },
] as const;

let fileAdaptersRegistered = false;

export const studioFileBatchRenameAdapter: OperationAdapter<
  BatchRenameConfig,
  { files: StagedStudioFile[] },
  { blob: Blob; filename: string; count: number }
> = {
  operation: {
    id: 'studio.file.batch-rename',
    toolSlug: 'hash-generator',
    version: '2.0.0',
    title: 'Export Batch-Renamed File Copies (ZIP)',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    const plan = planBatchRename(input.files, config);
    const map = new Map(plan.map(r => [r.fileId, r.newPath]));
    const zipBytes = await exportMappedCopiesZip({
      files: input.files,
      pathByFileId: map,
      includeManifest: {
        filename: '_n1_rename_mapping.json',
        text: JSON.stringify(plan, null, 2),
      },
      signal: ctx.signal,
      onProgress: (frac, label) => ctx.onProgress(Math.round(frac * 100), label),
    });
    const outCopy = new Uint8Array(zipBytes.byteLength);
    outCopy.set(zipBytes);
    return {
      blob: new Blob([outCopy], { type: 'application/zip' }),
      filename: 'n1-renamed-files.zip',
      count: plan.length,
    };
  },
};

export const studioFileArchiveZipAdapter: OperationAdapter<
  { preserveFolders: boolean; archiveName?: string },
  { files: StagedStudioFile[] },
  { blob: Blob; filename: string }
> = {
  operation: {
    id: 'studio.file.archive-zip',
    toolSlug: 'hash-generator',
    version: '2.0.0',
    title: 'Build Safe ZIP Archive',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    const map = new Map<string, string>();
    const used = new Set<string>();
    for (const f of input.files) {
      let path = config.preserveFolders ? f.relativePath || f.name : f.name;
      while (used.has(path.toLowerCase())) path = `copy_${path}`;
      used.add(path.toLowerCase());
      map.set(f.id, path);
    }
    const zipBytes = await exportMappedCopiesZip({
      files: input.files,
      pathByFileId: map,
      signal: ctx.signal,
      onProgress: (frac, label) => ctx.onProgress(Math.round(frac * 100), label),
    });
    const outCopy = new Uint8Array(zipBytes.byteLength);
    outCopy.set(zipBytes);
    return {
      blob: new Blob([outCopy], { type: 'application/zip' }),
      filename: config.archiveName?.trim() || 'n1-archive.zip',
    };
  },
};

export const studioFileDuplicateScanAdapter: OperationAdapter<
  Record<string, never>,
  { files: StagedStudioFile[] },
  DuplicateScanResult
> = {
  operation: {
    id: 'studio.file.find-duplicates',
    toolSlug: 'hash-generator',
    version: '2.0.0',
    title: 'Find Exact SHA-256 Duplicates',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    return await findExactDuplicates({
      files: input.files,
      signal: ctx.signal,
      onProgress: (frac, label) => ctx.onProgress(Math.round(frac * 100), label),
    });
  },
};

export const studioFileChecksumAdapter: OperationAdapter<
  { format: 'sha256sum' | 'json' | 'csv' },
  { files: StagedStudioFile[] },
  { entries: FileChecksumEntry[]; manifestText: string }
> = {
  operation: {
    id: 'studio.file.checksum-manifest',
    toolSlug: 'hash-generator',
    version: '2.0.0',
    title: 'Compute Streaming SHA-256 / SHA-512 Manifest',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    const entries = await computeIntegrityChecksums({
      files: input.files,
      signal: ctx.signal,
      onProgress: (frac, label) => ctx.onProgress(Math.round(frac * 100), label),
    });
    return {
      entries,
      manifestText: buildIntegrityManifest(entries, config.format),
    };
  },
};

export const studioFileOrganizeZipAdapter: OperationAdapter<
  { strategy: OrganizationStrategy; customPattern?: string },
  { files: StagedStudioFile[] },
  { blob: Blob; filename: string }
> = {
  operation: {
    id: 'studio.file.organize-zip',
    toolSlug: 'hash-generator',
    version: '2.0.0',
    title: 'Export Organized Copies (ZIP)',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    const plan = planFileOrganization(input.files, config.strategy, config.customPattern);
    const map = new Map(plan.map(r => [r.fileId, r.targetPath]));
    const zipBytes = await exportMappedCopiesZip({
      files: input.files,
      pathByFileId: map,
      includeManifest: {
        filename: '_n1_organization_plan.json',
        text: JSON.stringify(plan, null, 2),
      },
      signal: ctx.signal,
      onProgress: (frac, label) => ctx.onProgress(Math.round(frac * 100), label),
    });
    const outCopy = new Uint8Array(zipBytes.byteLength);
    outCopy.set(zipBytes);
    return {
      blob: new Blob([outCopy], { type: 'application/zip' }),
      filename: 'n1-organized-files.zip',
    };
  },
};

export function registerFileStudioOperations(): void {
  if (fileAdaptersRegistered) return;
  processingEngine.registerAdapter(studioFileBatchRenameAdapter);
  processingEngine.registerAdapter(studioFileArchiveZipAdapter);
  processingEngine.registerAdapter(studioFileDuplicateScanAdapter);
  processingEngine.registerAdapter(studioFileChecksumAdapter);
  processingEngine.registerAdapter(studioFileOrganizeZipAdapter);
  fileAdaptersRegistered = true;
}
