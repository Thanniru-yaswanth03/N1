import { decodeImageFile } from './decoder';
import { transformAndEncodeImage } from './encoder';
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
  onProgress?: (stage: 'decoding' | 'converting', progress: number, sourceDims?: ImageDimensions) => void;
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

interface ManagedWorker {
  id: number;
  worker: Worker;
  busy: boolean;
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
 * Adaptive Web Worker Pool with Main-Thread Fallback & Crash Recovery.
 * Lazy-loads workers only when a batch starts and cleanly terminates all workers on dispose().
 */
export class ImageWorkerPool {
  private workers: ManagedWorker[] = [];
  private activeJobHandlers = new Map<
    string,
    {
      workerId: number;
      onProgress?: ConversionJobInput['onProgress'];
      resolve: (out: ConversionJobOutput) => void;
      reject: (err: Error) => void;
    }
  >();
  private maxWorkers: number;
  private disposed = false;
  private useMainThreadFallback = false;

  constructor(maxWorkers = 2) {
    this.maxWorkers = Math.max(1, Math.min(8, maxWorkers));
  }

  setMaxWorkers(nextCount: number): void {
    this.maxWorkers = Math.max(1, Math.min(8, nextCount));
    // Trim excess idle workers immediately
    while (this.workers.length > this.maxWorkers) {
      const idleIdx = this.workers.findIndex(w => !w.busy);
      if (idleIdx === -1) break;
      const [removed] = this.workers.splice(idleIdx, 1);
      removed?.worker.terminate();
    }
  }

  private spawnWorker(id: number): ManagedWorker | null {
    if (
      this.disposed ||
      this.useMainThreadFallback ||
      typeof Worker === 'undefined' ||
      typeof OffscreenCanvas === 'undefined'
    ) {
      this.useMainThreadFallback = true;
      return null;
    }

    try {
      const worker = new Worker(
        new URL('./image-converter.worker.ts', import.meta.url),
        { type: 'module' }
      );

      const managed: ManagedWorker = { id, worker, busy: false };

      worker.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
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
            worker.postMessage(
              { type: 'HEIC_BITMAP_RESULT', requestId: msg.requestId, bitmap },
              [bitmap]
            );
          } catch (err) {
            worker.postMessage({
              type: 'HEIC_BITMAP_RESULT',
              requestId: msg.requestId,
              error: err instanceof Error ? err.message : 'HEIC decoder failed',
            });
          }
          return;
        }

        const handler = this.activeJobHandlers.get(msg.jobId);
        if (!handler) return;

        if (msg.type === 'JOB_PROGRESS') {
          handler.onProgress?.(msg.stage, msg.progress, msg.sourceDimensions);
          return;
        }

        if (msg.type === 'JOB_COMPLETE') {
          this.activeJobHandlers.delete(msg.jobId);
          managed.busy = false;
          const blob = new Blob([msg.buffer], { type: msg.outputMime });
          handler.resolve({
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
          this.activeJobHandlers.delete(msg.jobId);
          managed.busy = false;
          handler.reject(new Error(msg.error));
        }
      };

      worker.onerror = ev => {
        // Fail active job running on crashed worker and remove worker cleanly
        for (const [jobId, handler] of this.activeJobHandlers.entries()) {
          if (handler.workerId === id) {
            this.activeJobHandlers.delete(jobId);
            handler.reject(new Error(ev.message || 'Worker thread terminated unexpectedly'));
          }
        }
        const idx = this.workers.findIndex(w => w.id === id);
        if (idx !== -1) {
          this.workers.splice(idx, 1);
        }
        try {
          worker.terminate();
        } catch {
          // ignore
        }
      };

      return managed;
    } catch {
      this.useMainThreadFallback = true;
      return null;
    }
  }

  private acquireIdleWorker(): ManagedWorker | null {
    const idle = this.workers.find(w => !w.busy);
    if (idle) return idle;
    if (this.workers.length < this.maxWorkers) {
      const next = this.spawnWorker(Date.now() + this.workers.length + Math.random());
      if (next) {
        this.workers.push(next);
        return next;
      }
    }
    return null;
  }

  async runJob(input: ConversionJobInput): Promise<ConversionJobOutput> {
    if (this.disposed) {
      throw new Error('Conversion worker pool has been terminated.');
    }

    const managed = this.acquireIdleWorker();
    if (!managed || this.useMainThreadFallback) {
      return this.runOnMainThread(input);
    }

    managed.busy = true;
    return await new Promise<ConversionJobOutput>((resolve, reject) => {
      this.activeJobHandlers.set(input.jobId, {
        workerId: managed.id,
        onProgress: input.onProgress,
        resolve,
        reject,
      });

      managed.worker.postMessage({
        type: 'CONVERT_JOB',
        jobId: input.jobId,
        file: input.file,
        sourceFormat: input.sourceFormat,
        settings: input.settings,
        lowMemoryMode: input.lowMemoryMode,
        nativeHeicSupported: input.nativeHeicSupported,
        aaeData: input.aaeData,
      });
    });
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
      onProgress,
    } = input;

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

  dispose(): void {
    this.disposed = true;
    for (const [, handler] of this.activeJobHandlers.entries()) {
      handler.reject(new Error('Conversion cancelled cleanly.'));
    }
    this.activeJobHandlers.clear();
    for (const w of this.workers) {
      try {
        w.worker.terminate();
      } catch {
        // ignore
      }
    }
    this.workers = [];
  }
}
