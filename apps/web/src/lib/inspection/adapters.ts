import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { computeStreamingChecksums } from './hash-stream';
import type { HashWorkerResponse } from './file-hash.worker';
import { detectFileSignature } from './format-detector';
import {
  extractAaeDetails,
  extractArchiveDetails,
  extractImageDetails,
  extractMediaDetails,
  extractPdfDetails,
  extractTextDetails,
} from './metadata-extractor';
import type { ChecksumRecord, FormatDetectionResult } from './types';

export interface InspectAdapterInput {
  file: File;
}

export interface InspectAdapterOutput {
  detection: FormatDetectionResult;
  details: Awaited<ReturnType<typeof extractAllMetadata>>;
  sensitiveFlags: string[];
}

export interface ChecksumAdapterInput {
  file: File;
  jobKey: string;
  onByteProgress?: (pct: number, bytesProcessed: number, totalBytes: number) => void;
}

async function extractAllMetadata(file: File, detection: FormatDetectionResult) {
  const image = detection.category === 'image' ? await extractImageDetails(file, detection) : undefined;
  const pdf = detection.formatId === 'pdf' ? await extractPdfDetails(file) : undefined;
  const media =
    detection.category === 'audio' || detection.category === 'video'
      ? await extractMediaDetails(file, detection)
      : undefined;
  const text =
    detection.category === 'text' ||
    detection.category === 'data' ||
    detection.formatId === 'html'
      ? await extractTextDetails(file, detection)
      : undefined;
  const archive = await extractArchiveDetails(file, detection);
  const aae = detection.formatId === 'aae' ? await extractAaeDetails(file) : undefined;
  return { image, pdf, media, text, archive, aae };
}

function collectSensitiveFlags(
  detection: FormatDetectionResult,
  details: Awaited<ReturnType<typeof extractAllMetadata>>
): string[] {
  const flags: string[] = [];
  if (details.image?.hasGpsMetadata) {
    flags.push('EXIF GPS coordinates present');
  }
  if (details.image?.cameraMake || details.image?.cameraModel) {
    flags.push('Camera device metadata present');
  }
  if (details.pdf?.author || details.pdf?.creator) {
    flags.push('PDF author/creator metadata present');
  }
  if (details.pdf?.hasJavaScriptMarkers) {
    flags.push('PDF contains /JS action markers');
  }
  if (detection.isMismatch) {
    flags.push('Extension contradicts detected binary signature');
  }
  if (details.archive?.bombRisk) {
    flags.push('High archive compression ratio (decompression bomb safeguard triggered)');
  }
  if ((details.archive?.unsafePathsCount ?? 0) > 0) {
    flags.push(`Archive contains ${details.archive!.unsafePathsCount} traversal path(s)`);
  }
  return flags;
}

export const lensFileInspectAdapter: OperationAdapter<
  Record<string, never>,
  InspectAdapterInput,
  InspectAdapterOutput
> = {
  operation: {
    id: 'lens.file.inspect',
    toolSlug: 'n1-lens',
    version: '2.0.0',
    title: 'N1 Lens File Inspection',
    resourceClass: 'lightweight',
    cancellable: true,
    supportsBatch: true,
    supportsPause: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    if (ctx.signal.aborted) throw new Error('Inspection cancelled');
    await ctx.waitIfPaused?.();
    ctx.onProgress(20, 'signature-scan');
    const detection = await detectFileSignature(input.file);
    if (ctx.signal.aborted) throw new Error('Inspection cancelled');
    await ctx.waitIfPaused?.();
    ctx.onProgress(60, 'metadata-extract');
    const details = await extractAllMetadata(input.file, detection);
    if (ctx.signal.aborted) throw new Error('Inspection cancelled');
    const sensitiveFlags = collectSensitiveFlags(detection, details);
    ctx.onProgress(100, 'completed');
    return { detection, details, sensitiveFlags };
  },
};

async function runChecksumInWorker(
  file: File,
  jobKey: string,
  signal: AbortSignal,
  onProgress: (pct: number, bytesProcessed: number, totalBytes: number) => void
): Promise<ChecksumRecord> {
  const worker = new Worker(new URL('./file-hash.worker.ts', import.meta.url));
  return await new Promise<ChecksumRecord>((resolve, reject) => {
    const cleanup = () => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const onAbort = () => {
      try {
        worker.postMessage({ type: 'CANCEL', jobId: jobKey });
      } catch {
        // Ignore postMessage failure on termination
      }
      cleanup();
      reject(new Error('Checksum calculation cancelled'));
    };

    if (signal.aborted) {
      cleanup();
      reject(new Error('Checksum calculation cancelled'));
      return;
    }

    signal.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<HashWorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.jobId !== jobKey) return;
      if (msg.type === 'PROGRESS') {
        onProgress(msg.progress ?? 0, msg.bytesProcessed ?? 0, msg.totalBytes ?? file.size);
      } else if (msg.type === 'RESULT') {
        cleanup();
        resolve({
          sha256: msg.sha256 || '',
          sha512: msg.sha512 || '',
          bytesHashed: msg.bytesProcessed ?? file.size,
          computedAt: Date.now(),
          durationMs: msg.durationMs ?? 1,
        });
      } else if (msg.type === 'CANCELLED') {
        cleanup();
        reject(new Error('Checksum calculation cancelled'));
      } else if (msg.type === 'ERROR') {
        cleanup();
        reject(new Error(msg.error || 'Worker checksum error'));
      }
    };

    worker.onerror = () => {
      cleanup();
      reject(new Error('Checksum Web Worker failed to initialize'));
    };

    worker.postMessage({ type: 'HASH_FILE', jobId: jobKey, file });
  });
}

export const lensFileChecksumAdapter: OperationAdapter<
  Record<string, never>,
  ChecksumAdapterInput,
  ChecksumRecord
> = {
  operation: {
    id: 'lens.file.checksum',
    toolSlug: 'n1-lens',
    version: '2.0.0',
    title: 'Streaming SHA-256 / SHA-512 Checksum',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsPause: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    const canUseWorker = typeof Worker !== 'undefined';
    if (canUseWorker && !ctx.lowMemoryMode) {
      try {
        return await runChecksumInWorker(
          input.file,
          input.jobKey,
          ctx.signal,
          (pct, bytesProcessed, totalBytes) => {
            ctx.onProgress(pct, 'hashing', {
              completedUnits: bytesProcessed,
              totalUnits: totalBytes,
            });
            input.onByteProgress?.(pct, bytesProcessed, totalBytes);
          }
        );
      } catch (err) {
        if (ctx.signal.aborted) throw err;
        // Fall through cleanly to bounded main-thread chunked stream if Worker init blocked
      }
    }

    const res = await computeStreamingChecksums({
      file: input.file,
      signal: ctx.signal,
      waitIfPaused: ctx.waitIfPaused,
      onProgress: (pct, bytesProcessed, totalBytes) => {
        ctx.onProgress(pct, 'hashing', {
          completedUnits: bytesProcessed,
          totalUnits: totalBytes,
        });
        input.onByteProgress?.(pct, bytesProcessed, totalBytes);
      },
    });

    return {
      sha256: res.sha256,
      sha512: res.sha512,
      bytesHashed: res.bytesHashed,
      computedAt: Date.now(),
      durationMs: res.durationMs,
    };
  },
};

let lensAdaptersRegistered = false;

export function registerLensAdapters(): void {
  if (lensAdaptersRegistered) return;
  processingEngine.registerAdapter(lensFileInspectAdapter);
  processingEngine.registerAdapter(lensFileChecksumAdapter);
  lensAdaptersRegistered = true;
}
