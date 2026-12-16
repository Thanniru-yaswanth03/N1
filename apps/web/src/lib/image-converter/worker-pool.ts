import { decodeImageFile } from './decoder';
import { transformAndEncodeImage } from './encoder';
import { processingEngine } from '../processing/engine';
import { ProcessingException } from '../processing/errors';
import { SharedWorkerPool } from '../processing/worker-pool';
import {
  AaeParsedData,
  ConversionSettings,
  ImageDimensions,
  InputImageFormat,
} from './types';

export interface ConversionJobInput {
  jobId: string;
  file: File;
  sourceFormat: InputImageFormat;
  settings: ConversionSettings;
  lowMemoryMode: boolean;
  nativeHeicSupported: boolean;
  aaeData?: AaeParsedData | null;
  signal?: AbortSignal;
  onProgress?: (
    stage: 'decoding' | 'converting',
    progress: number,
    sourceDims?: ImageDimensions
  ) => void;
}

export interface ConversionJobOutput {
  blob: Blob;
  outputMime: string;
  outputDimensions: ImageDimensions;
  sourceDimensions: ImageDimensions;
  metadataPreserved: boolean;
  gpsStripped: boolean;
  experimentalAaeApplied: boolean;
  experimentalAaeNote?: string;
  processingMs: number;
}

type WorkerInboundMessage =
  | {
      type: 'JOB_PROGRESS';
      jobId: string;
      stage: 'decoding' | 'converting';
      progress: number;
      sourceDimensions?: ImageDimensions;
    }
  | {
      type: 'JOB_COMPLETE';
      jobId: string;
      buffer: ArrayBuffer;
      outputMime: string;
      outputDimensions: ImageDimensions;
      sourceDimensions: ImageDimensions;
      metadataPreserved: boolean;
      gpsStripped: boolean;
      experimentalAaeApplied: boolean;
      experimentalAaeNote?: string;
      processingMs: number;
    }
  | {
      type: 'JOB_ERROR';
      jobId: string;
      error: string;
    }
  | {
      type: 'REQUEST_HEIC_BITMAP';
      requestId: string;
      blob: Blob;
    };

/**
 * Image Converter Worker Pool built directly atop N1's shared Web Worker pool
 * with cooperative + worker-termination cancellation, idle worker reaping,
 * main-thread fallback, and HEIC bitmap RPC bridging.
 */
export class ImageWorkerPool {
  private sharedPool: SharedWorkerPool;
  private useMainThreadFallback = false;
  private disposed = false;

  constructor(maxWorkers = 2) {
    this.sharedPool = new SharedWorkerPool(
      () =>
        new Worker(new URL('./image-converter.worker.ts', import.meta.url), {
          type: 'module',
        }),
      { maxWorkers, idleTimeoutMs: 20_000 }
    );
    processingEngine.setWorkerMetricsProvider(() => ({
      active: this.sharedPool.getActiveWorkerCount(),
      initMs: this.sharedPool.getInitDurationMs(),
    }));
  }

  setMaxWorkers(nextCount: number): void {
    this.sharedPool.setMaxWorkers(nextCount);
  }

  getActiveWorkerCount(): number {
    return this.sharedPool.getActiveWorkerCount();
  }

  getInitDurationMs(): number | null {
    return this.sharedPool.getInitDurationMs();
  }

  async runJob(input: ConversionJobInput): Promise<ConversionJobOutput> {
    if (this.disposed) {
      throw new ProcessingException('CANCELLED', 'Conversion worker pool has been terminated.');
    }
    if (input.signal?.aborted) {
      throw new ProcessingException('CANCELLED', 'Conversion cancelled before start.');
    }

    const canSpawnWorker =
      !this.useMainThreadFallback &&
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined';

    if (!canSpawnWorker) {
      return this.runOnMainThread(input);
    }

    try {
      return await this.sharedPool.runWithWorker<ConversionJobOutput>({
        jobId: input.jobId,
        attemptId: `img_${input.jobId}`,
        timeoutMs: 120_000,
        signal: input.signal,
        message: {
          type: 'CONVERT_JOB',
          jobId: input.jobId,
          file: input.file,
          sourceFormat: input.sourceFormat,
          settings: input.settings,
          lowMemoryMode: input.lowMemoryMode,
          nativeHeicSupported: input.nativeHeicSupported,
          aaeData: input.aaeData,
        },
        onMessage: async (event: MessageEvent<WorkerInboundMessage>, helpers) => {
          const msg = event.data;
          if (!msg) return;

          if (msg.type === 'REQUEST_HEIC_BITMAP') {
            try {
              const { heicTo } = await import('heic-to/csp');
              const bitmap = await heicTo({
                blob: msg.blob,
                type: 'bitmap',
                options: { imageOrientation: 'from-image' },
              });
              helpers.worker.postMessage(
                { type: 'HEIC_BITMAP_RESULT', requestId: msg.requestId, bitmap },
                [bitmap]
              );
            } catch (err) {
              helpers.worker.postMessage({
                type: 'HEIC_BITMAP_RESULT',
                requestId: msg.requestId,
                error: err instanceof Error ? err.message : 'HEIC decoder failed',
              });
            }
            return;
          }

          if (msg.jobId !== input.jobId) return;

          if (msg.type === 'JOB_PROGRESS') {
            input.onProgress?.(msg.stage, msg.progress, msg.sourceDimensions);
            return;
          }

          if (msg.type === 'JOB_COMPLETE') {
            const blob = new Blob([msg.buffer], { type: msg.outputMime });
            helpers.resolve({
              blob,
              outputMime: msg.outputMime,
              outputDimensions: msg.outputDimensions,
              sourceDimensions: msg.sourceDimensions,
              metadataPreserved: msg.metadataPreserved,
              gpsStripped: msg.gpsStripped,
              experimentalAaeApplied: msg.experimentalAaeApplied,
              experimentalAaeNote: msg.experimentalAaeNote,
              processingMs: msg.processingMs,
            });
            return;
          }

          if (msg.type === 'JOB_ERROR') {
            helpers.reject(new ProcessingException('ENCODE_FAILED', msg.error));
          }
        },
      });
    } catch (err) {
      if (err instanceof ProcessingException && err.code === 'CANCELLED') {
        throw err;
      }
      // If browser failed to bootstrap module worker cleanly, transparently degrade once
      if (
        this.sharedPool.getTotalWorkerCount() === 0 &&
        !(err instanceof ProcessingException && err.code === 'ENCODE_FAILED')
      ) {
        this.useMainThreadFallback = true;
        return this.runOnMainThread(input);
      }
      throw err;
    }
  }

  private async runOnMainThread(input: ConversionJobInput): Promise<ConversionJobOutput> {
    const startTime = performance.now();
    const {
      file,
      sourceFormat,
      settings,
      lowMemoryMode,
      nativeHeicSupported,
      aaeData,
      signal,
      onProgress,
    } = input;

    if (signal?.aborted) {
      throw new ProcessingException('CANCELLED', 'Conversion cancelled.');
    }

    const needsSourceBytes =
      settings.metadataMode !== 'strip-all' &&
      settings.outputFormat !== 'bmp' &&
      settings.outputFormat !== 'avif';

    const sourceBytes = needsSourceBytes
      ? new Uint8Array(await file.slice(0, Math.min(file.size, 256 * 1024)).arrayBuffer())
      : undefined;

    onProgress?.('decoding', 25);

    const decoded = await decodeImageFile({
      blob: file,
      format: sourceFormat,
      nativeHeicSupported,
    });

    if (signal?.aborted) {
      throw new ProcessingException('CANCELLED', 'Conversion cancelled after decode.');
    }

    const sourceDimensions = { width: decoded.width, height: decoded.height };
    onProgress?.('converting', 65, sourceDimensions);

    const encoded = await transformAndEncodeImage({
      decoded,
      sourceFormat,
      sourceBytes,
      settings,
      lowMemoryMode,
      aaeData,
    });

    return {
      blob: encoded.blob,
      outputMime: encoded.outputMime,
      outputDimensions: encoded.outputDimensions,
      sourceDimensions,
      metadataPreserved: encoded.metadataPreserved,
      gpsStripped: encoded.gpsStripped,
      experimentalAaeApplied: encoded.experimentalAaeApplied,
      experimentalAaeNote: encoded.experimentalAaeNote,
      processingMs: Math.round(performance.now() - startTime),
    };
  }

  cancelJob(jobId: string): boolean {
    return this.sharedPool.cancelJob(jobId);
  }

  dispose(): void {
    this.disposed = true;
    this.sharedPool.dispose();
  }
}

let singletonImagePool: ImageWorkerPool | null = null;

export function getSharedImageWorkerPool(maxWorkers = 2): ImageWorkerPool {
  if (!singletonImagePool) {
    singletonImagePool = new ImageWorkerPool(maxWorkers);
  } else {
    singletonImagePool.setMaxWorkers(maxWorkers);
  }
  return singletonImagePool;
}

export function disposeSharedImageWorkerPool(): void {
  if (singletonImagePool) {
    singletonImagePool.dispose();
    singletonImagePool = null;
  }
}
