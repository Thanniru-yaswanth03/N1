/// <reference lib="webworker" />

import { decodeImageFile } from './decoder';
import { transformAndEncodeImage } from './encoder';
import { AaeParsedData, ConversionSettings, InputImageFormat } from './types';

export interface WorkerJobRequest {
  type: 'CONVERT_JOB';
  jobId: string;
  file: File;
  sourceFormat: InputImageFormat;
  settings: ConversionSettings;
  lowMemoryMode: boolean;
  nativeHeicSupported: boolean;
  aaeData?: AaeParsedData | null;
}

export interface WorkerHeicBitmapResponse {
  type: 'HEIC_BITMAP_RESULT';
  requestId: string;
  bitmap?: ImageBitmap;
  error?: string;
}

type WorkerInbound = WorkerJobRequest | WorkerHeicBitmapResponse;

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

const pendingHeicRequests = new Map<
  string,
  { resolve: (bmp: ImageBitmap) => void; reject: (err: Error) => void }
>();

function requestMainThreadHeicDecode(blob: Blob): Promise<ImageBitmap> {
  return new Promise<ImageBitmap>((resolve, reject) => {
    const requestId = `heic_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    pendingHeicRequests.set(requestId, { resolve, reject });
    workerScope.postMessage({
      type: 'REQUEST_HEIC_BITMAP',
      requestId,
      blob,
    });
  });
}

workerScope.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'HEIC_BITMAP_RESULT') {
    const pending = pendingHeicRequests.get(msg.requestId);
    if (!pending) return;
    pendingHeicRequests.delete(msg.requestId);
    if (msg.bitmap) {
      pending.resolve(msg.bitmap);
    } else {
      pending.reject(new Error(msg.error || 'Main thread HEIC decode failed'));
    }
    return;
  }

  if (msg.type === 'CONVERT_JOB') {
    const {
      jobId,
      file,
      sourceFormat,
      settings,
      lowMemoryMode,
      nativeHeicSupported,
      aaeData,
    } = msg;

    const startTime = performance.now();

    try {
      // Read source bytes ONLY when needed for EXIF preservation or formats needing full container scan
      const needsSourceBytes =
        settings.metadataMode !== 'strip-all' &&
        settings.outputFormat !== 'bmp' &&
        settings.outputFormat !== 'avif';

      const sourceBytes = needsSourceBytes
        ? new Uint8Array(await file.slice(0, Math.min(file.size, 256 * 1024)).arrayBuffer())
        : undefined;

      workerScope.postMessage({
        type: 'JOB_PROGRESS',
        jobId,
        stage: 'decoding',
        progress: 25,
      });

      const decoded = await decodeImageFile({
        blob: file,
        format: sourceFormat,
        nativeHeicSupported,
        onRequestMainThreadHeic: requestMainThreadHeicDecode,
      });

      const sourceWidth = decoded.width;
      const sourceHeight = decoded.height;

      workerScope.postMessage({
        type: 'JOB_PROGRESS',
        jobId,
        stage: 'converting',
        progress: 65,
        sourceDimensions: { width: sourceWidth, height: sourceHeight },
      });

      const encoded = await transformAndEncodeImage({
        decoded,
        sourceFormat,
        sourceBytes,
        settings,
        lowMemoryMode,
        aaeData,
      });

      const buffer = await encoded.blob.arrayBuffer();
      const processingMs = Math.round(performance.now() - startTime);

      workerScope.postMessage(
        {
          type: 'JOB_COMPLETE',
          jobId,
          buffer,
          outputMime: encoded.outputMime,
          outputDimensions: encoded.outputDimensions,
          sourceDimensions: { width: sourceWidth, height: sourceHeight },
          metadataPreserved: encoded.metadataPreserved,
          gpsStripped: encoded.gpsStripped,
          experimentalAaeApplied: encoded.experimentalAaeApplied,
          experimentalAaeNote: encoded.experimentalAaeNote,
          processingMs,
        },
        [buffer]
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
          ? err
          : 'Worker conversion failed unexpectedly.';
      workerScope.postMessage({
        type: 'JOB_ERROR',
        jobId,
        error: message,
      });
    }
  }
};
