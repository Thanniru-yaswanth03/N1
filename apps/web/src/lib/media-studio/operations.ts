import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { encodeProcessedAudioChannels } from './audio-engine';
import { extractAudioFromVideoBlob, extractSelectedVideoFrame, transcodeVideoLocally } from './video-engine';
import type {
  AudioEditConfig,
  FrameImageFormat,
  MediaCapabilityReport,
  MediaExportResult,
  VideoEditConfig,
} from './types';

export const MEDIA_STUDIO_OPERATION_CATALOG = [
  {
    id: 'studio.media.process-audio',
    title: 'Process & Export Local Audio',
    resourceClass: 'media-intensive' as const,
  },
  {
    id: 'studio.media.process-video',
    title: 'Transcode, Trim, Compress & GIF Video',
    resourceClass: 'memory-intensive' as const,
  },
  {
    id: 'studio.media.extract-audio',
    title: 'Extract & Export Audio Track from Video',
    resourceClass: 'media-intensive' as const,
  },
  {
    id: 'studio.media.extract-frame',
    title: 'Capture Video Frame Image',
    resourceClass: 'lightweight' as const,
  },
] as const;

export interface MediaAudioJobInput {
  sourceChannels: Float32Array[];
  sourceSampleRate: number;
  sourceFilename: string;
  inputBytes: number;
  config: AudioEditConfig;
  capabilityReport: MediaCapabilityReport;
}

export interface MediaVideoJobInput {
  videoBlob: Blob;
  filename: string;
  config: VideoEditConfig;
  capabilityReport: MediaCapabilityReport;
}

export interface MediaExtractAudioJobInput {
  videoBlob: Blob;
  filename: string;
  audioConfig: AudioEditConfig;
  capabilityReport: MediaCapabilityReport;
}

export interface MediaExtractFrameJobInput {
  videoBlob: Blob;
  filename: string;
  timeSec: number;
  rotationDeg: 0 | 90 | 180 | 270;
  targetWidth: VideoEditConfig['targetWidth'];
  format: FrameImageFormat;
}

export const studioMediaAudioAdapter: OperationAdapter<
  Record<string, never>,
  MediaAudioJobInput,
  MediaExportResult
> = {
  operation: {
    id: 'studio.media.process-audio',
    toolSlug: 'media-studio',
    version: '2.0.0',
    title: 'Local Audio Conversion, Trim & DSP',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return encodeProcessedAudioChannels({
      ...input,
      signal: ctx.signal,
      onProgress: (p, msg) => ctx.onProgress(p, msg),
    });
  },
};

export const studioMediaVideoAdapter: OperationAdapter<
  Record<string, never>,
  MediaVideoJobInput,
  MediaExportResult
> = {
  operation: {
    id: 'studio.media.process-video',
    toolSlug: 'media-studio',
    version: '2.0.0',
    title: 'Local Video Transcode, Trim, Compress & GIF',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return transcodeVideoLocally({
      ...input,
      signal: ctx.signal,
      onProgress: (p, msg) => ctx.onProgress(p, msg),
    });
  },
};

export const studioMediaExtractAudioAdapter: OperationAdapter<
  Record<string, never>,
  MediaExtractAudioJobInput,
  MediaExportResult
> = {
  operation: {
    id: 'studio.media.extract-audio',
    toolSlug: 'media-studio',
    version: '2.0.0',
    title: 'Extract Audio Track from Video',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return extractAudioFromVideoBlob({
      ...input,
      signal: ctx.signal,
      onProgress: (p, msg) => ctx.onProgress(p, msg),
    });
  },
};

export const studioMediaExtractFrameAdapter: OperationAdapter<
  Record<string, never>,
  MediaExtractFrameJobInput,
  MediaExportResult
> = {
  operation: {
    id: 'studio.media.extract-frame',
    toolSlug: 'media-studio',
    version: '2.0.0',
    title: 'Capture Video Frame Image',
    resourceClass: 'lightweight',
    cancellable: false,
    supportsBatch: false,
    supportsRetry: false,
    supportsDetach: false,
  },
  async run(input) {
    return extractSelectedVideoFrame(input);
  },
};

let mediaAdaptersRegistered = false;

export function ensureMediaOperationsRegistered(): void {
  if (mediaAdaptersRegistered) return;
  processingEngine.registerAdapter(studioMediaAudioAdapter);
  processingEngine.registerAdapter(studioMediaVideoAdapter);
  processingEngine.registerAdapter(studioMediaExtractAudioAdapter);
  processingEngine.registerAdapter(studioMediaExtractFrameAdapter);
  mediaAdaptersRegistered = true;
}
