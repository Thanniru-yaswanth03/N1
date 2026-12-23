import {
  decodeAudioBufferFromBlob,
  encodeProcessedAudioChannels,
  resampleChannelsOffline,
} from './audio-engine';
import {
  kbpsToBps,
  validateVideoExportConfiguration,
} from './capabilities';
import {
  MEDIA_MAX_GIF_DURATION_SEC,
  MEDIA_MAX_GIF_WIDTH_PX,
  type AudioEditConfig,
  type FrameImageFormat,
  type MediaCapabilityReport,
  type MediaExportResult,
  type VideoEditConfig,
} from './types';

const MAX_VIDEO_ENCODE_QUEUE = 4;
const MAX_AUDIO_ENCODE_QUEUE = 8;
const VIDEO_SEEK_TIMEOUT_MS = 10_000;
const ENCODER_BACKPRESSURE_POLL_MS = 20;

export class MediaExportError extends Error {
  public readonly code: string;
  public readonly stage: string;
  public readonly technicalDetails: string;

  constructor(params: {
    code: string;
    stage: string;
    message: string;
    technicalDetails: string;
  }) {
    super(params.message);
    this.name = 'MediaExportError';
    this.code = params.code;
    this.stage = params.stage;
    this.technicalDetails = params.technicalDetails;
  }
}

export function normalizeMediaEncoderError(
  err: unknown,
  stage: string,
  contextMeta: {
    format: string;
    width?: number;
    height?: number;
    fps?: number;
    bitrateBps?: number;
    codec?: string;
  }
): MediaExportError {
  if (err instanceof MediaExportError) return err;
  const rawName = err instanceof Error ? err.name : 'Error';
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Unknown browser media encoder failure';

  const details = [
    `Stage: ${stage}`,
    `Error: ${rawName}: ${rawMsg}`,
    `Format: ${contextMeta.format.toUpperCase()}`,
    contextMeta.codec ? `Codec: ${contextMeta.codec}` : null,
    contextMeta.width && contextMeta.height
      ? `Dimensions: ${contextMeta.width}×${contextMeta.height}`
      : null,
    contextMeta.fps ? `Frame rate: ${contextMeta.fps} fps` : null,
    contextMeta.bitrateBps ? `Bitrate: ${contextMeta.bitrateBps} bps` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return new MediaExportError({
    code: rawName || 'ENCODER_ERROR',
    stage,
    message: rawMsg,
    technicalDetails: details,
  });
}

export function computeVideoExportDimensions(
  srcWidth: number,
  srcHeight: number,
  targetWidth: VideoEditConfig['targetWidth'],
  rotationDeg: 0 | 90 | 180 | 270
): { width: number; height: number } {
  const safeW = Math.max(2, Math.round(srcWidth));
  const safeH = Math.max(2, Math.round(srcHeight));
  const swap = rotationDeg === 90 || rotationDeg === 270;
  const orientedW = swap ? safeH : safeW;
  const orientedH = swap ? safeW : safeH;

  let finalW = orientedW;
  let finalH = orientedH;
  if (targetWidth !== 'original' && orientedW > targetWidth) {
    const ratio = targetWidth / orientedW;
    finalW = targetWidth;
    finalH = Math.round(orientedH * ratio);
  }

  // H.264/VP8 WebCodecs requires even pixel dimensions
  const evenW = Math.max(2, finalW & ~1);
  const evenH = Math.max(2, finalH & ~1);
  return { width: evenW, height: evenH };
}

function drawRotatedVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  outWidth: number,
  outHeight: number,
  rotationDeg: 0 | 90 | 180 | 270
) {
  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.translate(outWidth / 2, outHeight / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  const drawW = rotationDeg === 90 || rotationDeg === 270 ? outHeight : outWidth;
  const drawH = rotationDeg === 90 || rotationDeg === 270 ? outWidth : outHeight;
  ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function nextEventLoopTurn(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

async function resolveFiniteVideoDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return Number(video.duration.toFixed(3));
  }
  // Chromium MediaRecorder WebM streams often report duration=Infinity until seeked near end
  await new Promise<void>(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('timeupdate', onUpdate);
      video.removeEventListener('seeked', onUpdate);
      clearTimeout(timer);
      resolve();
    };
    const onUpdate = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        done();
      }
    };
    const timer = setTimeout(done, 1500);
    video.addEventListener('timeupdate', onUpdate);
    video.addEventListener('seeked', onUpdate);
    try {
      video.currentTime = 1e7;
    } catch {
      done();
    }
  });

  if (video.currentTime > 0) {
    await new Promise<void>(resolve => {
      const resetDone = () => {
        video.removeEventListener('seeked', resetDone);
        clearTimeout(t);
        resolve();
      };
      const t = setTimeout(resetDone, 1000);
      video.addEventListener('seeked', resetDone, { once: true });
      try {
        video.currentTime = 0;
      } catch {
        resetDone();
      }
    });
  }

  return Number.isFinite(video.duration) && video.duration > 0
    ? Number(video.duration.toFixed(3))
    : 0;
}

export async function probeVideoMetadata(blob: Blob): Promise<{
  durationSec: number;
  width: number;
  height: number;
}> {
  const { video, durationSec, cleanup } = await openOffscreenVideo(blob);
  try {
    return {
      durationSec,
      width: video.videoWidth || 0,
      height: video.videoHeight || 0,
    };
  } finally {
    cleanup();
  }
}

async function openOffscreenVideo(blob: Blob): Promise<{
  video: HTMLVideoElement;
  durationSec: number;
  cleanup: () => void;
}> {
  if (typeof document === 'undefined') {
    throw new Error('DOM video element is unavailable.');
  }
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const cleanupListeners = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
        clearTimeout(timer);
      };
      const onLoaded = () => {
        cleanupListeners();
        resolve();
      };
      const onError = () => {
        cleanupListeners();
        reject(new Error(video.error?.message || 'Failed to decode video metadata in browser.'));
      };
      const timer = setTimeout(() => {
        cleanupListeners();
        reject(new Error('Timed out while loading video source in browser.'));
      }, VIDEO_SEEK_TIMEOUT_MS);
      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onError);
      video.load();
    });

    const durationSec = await resolveFiniteVideoDuration(video);
    return {
      video,
      durationSec,
      cleanup: () => {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          // ignore
        }
        URL.revokeObjectURL(url);
      },
    };
  } catch (err) {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function seekVideoToTime(
  video: HTMLVideoElement,
  targetSec: number,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Video export cancelled', 'AbortError');
  }
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0.05;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.005), targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.005 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () =>
      finish(new Error(video.error?.message || 'Video frame seek failed during export.'));
    const onAbort = () => finish(new DOMException('Video seek cancelled', 'AbortError'));
    const timer = setTimeout(() => {
      // Avoid deadlocking if browser never fires seeked on final partial frame
      finish();
    }, VIDEO_SEEK_TIMEOUT_MS);

    signal?.addEventListener('abort', onAbort, { once: true });
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = clamped;
  });
}

async function waitForEncoderQueueCapacity(params: {
  getQueueSize: () => number;
  maxQueueSize: number;
  isStopped: () => boolean;
  registerWaiter: (cb: () => void) => () => void;
  signal?: AbortSignal;
}): Promise<void> {
  while (!params.isStopped() && !params.signal?.aborted && params.getQueueSize() >= params.maxQueueSize) {
    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        unreg();
        params.signal?.removeEventListener('abort', finish);
        clearTimeout(timer);
        resolve();
      };
      const unreg = params.registerWaiter(finish);
      params.signal?.addEventListener('abort', finish, { once: true });
      const timer = setTimeout(finish, ENCODER_BACKPRESSURE_POLL_MS);
    });
  }
}

async function feedAndFlushPlanarAudio(params: {
  audioEncoder: AudioEncoder;
  audioChannels: Float32Array[];
  audioSampleRate: number;
  isStopped: () => boolean;
  recordFirstError: (err: unknown, stage: string) => MediaExportError;
  registerWaiter: (cb: () => void) => () => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { audioEncoder, audioChannels, audioSampleRate, isStopped, recordFirstError, registerWaiter, signal } =
    params;
  const len = audioChannels[0]?.length ?? 0;
  const nCh = audioChannels.length;

  for (let off = 0; off < len; off += 4096) {
    if (signal?.aborted) throw new DOMException('Audio mux cancelled', 'AbortError');
    if (isStopped()) return;

    await waitForEncoderQueueCapacity({
      getQueueSize: () => audioEncoder.encodeQueueSize,
      maxQueueSize: MAX_AUDIO_ENCODE_QUEUE,
      isStopped,
      registerWaiter,
      signal,
    });

    if (signal?.aborted) throw new DOMException('Audio mux cancelled', 'AbortError');
    if (isStopped() || audioEncoder.state !== 'configured') {
      throw recordFirstError(
        new Error('AudioEncoder is not configured for frame encoding.'),
        'AudioEncoder.preEncode'
      );
    }

    const frames = Math.min(4096, len - off);
    const planar = new Float32Array(frames * nCh);
    for (let c = 0; c < nCh; c++) {
      planar.set(audioChannels[c]!.subarray(off, off + frames), c * frames);
    }
    const ad = new AudioData({
      format: 'f32-planar',
      sampleRate: audioSampleRate,
      numberOfFrames: frames,
      numberOfChannels: nCh,
      timestamp: Math.round((off / audioSampleRate) * 1_000_000),
      data: planar,
    });
    try {
      audioEncoder.encode(ad);
    } catch (err) {
      throw recordFirstError(err, 'AudioEncoder.encode');
    } finally {
      ad.close();
    }
  }

  if (signal?.aborted) throw new DOMException('Audio flush cancelled', 'AbortError');
  if (isStopped()) return;
  try {
    await audioEncoder.flush();
  } catch (err) {
    throw recordFirstError(err, 'AudioEncoder.flush');
  }
}

export async function extractSelectedVideoFrame(params: {
  videoBlob: Blob;
  filename: string;
  timeSec: number;
  rotationDeg: 0 | 90 | 180 | 270;
  targetWidth: VideoEditConfig['targetWidth'];
  format: FrameImageFormat;
}): Promise<MediaExportResult> {
  const { videoBlob, filename, timeSec, rotationDeg, targetWidth, format } = params;
  const { video, cleanup } = await openOffscreenVideo(videoBlob);
  const canvas = document.createElement('canvas');

  try {
    await seekVideoToTime(video, timeSec);
    const dims = computeVideoExportDimensions(
      video.videoWidth || 640,
      video.videoHeight || 360,
      targetWidth,
      rotationDeg
    );
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context for frame extraction.');
    drawRotatedVideoFrame(ctx, video, dims.width, dims.height, rotationDeg);

    const mime =
      format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error(`Failed to encode frame as ${format}.`))),
        mime,
        format === 'png' ? 1 : 0.92
      );
    });

    const stem = filename.replace(/\.[^.]+$/, '') || 'frame';
    return {
      blob,
      filename: `${stem}-frame-${timeSec.toFixed(2)}s.${format === 'jpeg' ? 'jpg' : format}`,
      mimeType: mime,
      durationSec: 0,
      inputBytes: videoBlob.size,
      outputBytes: blob.size,
      width: dims.width,
      height: dims.height,
      exportCategory: 'frame',
      warnings: [],
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    cleanup();
  }
}

export async function extractAudioFromVideoBlob(params: {
  videoBlob: Blob;
  filename: string;
  audioConfig: AudioEditConfig;
  capabilityReport: MediaCapabilityReport;
  signal?: AbortSignal;
  onProgress?: (progress: number, message: string) => void;
}): Promise<MediaExportResult> {
  const { videoBlob, filename, audioConfig, capabilityReport, signal, onProgress } = params;
  onProgress?.(0.15, 'Decoding audio track from video container...');
  let decoded;
  try {
    decoded = await decodeAudioBufferFromBlob(videoBlob);
  } catch {
    throw new Error(
      'Could not extract an audio track (this video may have no audio stream or uses an unsupported audio codec).'
    );
  }
  return encodeProcessedAudioChannels({
    sourceChannels: decoded.channels,
    sourceSampleRate: decoded.sampleRate,
    sourceFilename: filename,
    inputBytes: videoBlob.size,
    config: {
      ...audioConfig,
      trimEndSec:
        audioConfig.trimEndSec > audioConfig.trimStartSec
          ? audioConfig.trimEndSec
          : decoded.durationSec,
    },
    capabilityReport,
    signal,
    onProgress,
  });
}

async function prepareClipAudioTrack(params: {
  videoBlob: Blob;
  startSec: number;
  endSec: number;
  useMp4: boolean;
  warnings: string[];
}): Promise<{
  audioChannels: Float32Array[];
  audioSampleRate: number;
  audioCodec: string;
} | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    params.warnings.push('AudioEncoder is unavailable; exporting video without audio track.');
    return null;
  }

  let decoded: Awaited<ReturnType<typeof decodeAudioBufferFromBlob>>;
  try {
    decoded = await decodeAudioBufferFromBlob(params.videoBlob);
  } catch {
    params.warnings.push('No decodable audio stream found; exported video-only clip.');
    return null;
  }

  const rawRate = decoded.sampleRate || 48_000;
  const startSamp = Math.floor(params.startSec * rawRate);
  const rawLen = decoded.channels[0]?.length ?? 0;
  const endSamp = Math.min(rawLen, Math.floor(params.endSec * rawRate));
  if (rawLen === 0 || endSamp <= startSamp) {
    params.warnings.push('Selected trim window contains no audio samples; exported video-only clip.');
    return null;
  }

  const chCount = decoded.channels.length >= 2 ? 2 : 1;
  let audioChannels: Float32Array[] = decoded.channels
    .slice(0, chCount)
    .map(c => c.slice(startSamp, endSamp));
  let targetRate = rawRate;
  const audioCodec = params.useMp4 ? 'mp4a.40.2' : 'opus';

  let support = await AudioEncoder.isConfigSupported({
    codec: audioCodec,
    sampleRate: targetRate,
    numberOfChannels: chCount,
    bitrate: 128_000,
  });

  // Resample to 48 kHz when container rate (e.g. 44.1kHz on Opus or 22.05kHz) isn't supported
  if (!support.supported && targetRate !== 48_000) {
    try {
      audioChannels = await resampleChannelsOffline(audioChannels, targetRate, 48_000);
      targetRate = 48_000;
      support = await AudioEncoder.isConfigSupported({
        codec: audioCodec,
        sampleRate: 48_000,
        numberOfChannels: chCount,
        bitrate: 128_000,
      });
    } catch {
      support = { supported: false };
    }
  }

  if (!support.supported) {
    params.warnings.push(
      `${params.useMp4 ? 'AAC' : 'Opus'} audio encoding (${targetRate} Hz) is unsupported in this browser; exported video-only clip.`
    );
    return null;
  }

  return {
    audioChannels,
    audioSampleRate: targetRate,
    audioCodec: support.config?.codec ?? audioCodec,
  };
}

export async function transcodeVideoLocally(params: {
  videoBlob: Blob;
  filename: string;
  config: VideoEditConfig;
  capabilityReport: MediaCapabilityReport;
  jobId?: string;
  signal?: AbortSignal;
  onProgress?: (progress: number, message: string) => void;
}): Promise<MediaExportResult> {
  const { videoBlob, filename, config, jobId, signal, onProgress } = params;
  if (signal?.aborted) throw new DOMException('Video processing cancelled', 'AbortError');

  const { video, durationSec: probedDur, cleanup } = await openOffscreenVideo(videoBlob);
  const canvas = document.createElement('canvas');

  try {
    const rawDur =
      probedDur > 0
        ? probedDur
        : Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 1;
    const startSec = Math.max(0, Math.min(Math.max(0, rawDur - 0.05), config.trimStartSec));
    const endSec = Math.max(
      startSec + 0.1,
      Math.min(rawDur, config.trimEndSec > 0 ? config.trimEndSec : rawDur)
    );
    const clipDuration = Number((endSec - startSec).toFixed(3));
    const warnings: string[] = [];

    if (config.outputFormat === 'gif') {
      if (clipDuration > MEDIA_MAX_GIF_DURATION_SEC) {
        throw new Error(
          `GIF duration (${clipDuration.toFixed(1)}s) exceeds safe ${MEDIA_MAX_GIF_DURATION_SEC}s browser memory cap. Trim clip shorter first.`
        );
      }
      const gifWidthCap =
        config.targetWidth === 'original' || config.targetWidth > MEDIA_MAX_GIF_WIDTH_PX
          ? MEDIA_MAX_GIF_WIDTH_PX
          : config.targetWidth;
      const dims = computeVideoExportDimensions(
        video.videoWidth || 640,
        video.videoHeight || 360,
        gifWidthCap,
        config.rotationDeg
      );
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Unable to acquire 2D canvas context for GIF encoding.');

      const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
      const gif = GIFEncoder();
      const fps = Math.min(15, Math.max(5, config.fps));
      const frameCount = Math.max(1, Math.round(clipDuration * fps));
      const delayMs = Math.round(1000 / fps);

      for (let i = 0; i < frameCount; i++) {
        if (signal?.aborted) throw new DOMException('GIF encoding cancelled', 'AbortError');
        const t = startSec + i / fps;
        await seekVideoToTime(video, t, signal);
        drawRotatedVideoFrame(ctx, video, dims.width, dims.height, config.rotationDeg);
        const imgData = ctx.getImageData(0, 0, dims.width, dims.height);
        const palette = quantize(imgData.data, 256);
        const indexed = applyPalette(imgData.data, palette);
        gif.writeFrame(indexed, dims.width, dims.height, { palette, delay: delayMs });
        onProgress?.((i + 1) / frameCount, `Encoding GIF frame ${i + 1}/${frameCount}...`);
        if (i % 2 === 0) await nextEventLoopTurn();
      }

      gif.finish();
      const bytes = gif.bytes();
      const blob = new Blob([Uint8Array.from(bytes)], { type: 'image/gif' });
      const stem = filename.replace(/\.[^.]+$/, '') || 'clip';
      return {
        blob,
        filename: `${stem}-clip.gif`,
        mimeType: 'image/gif',
        durationSec: clipDuration,
        inputBytes: videoBlob.size,
        outputBytes: blob.size,
        width: dims.width,
        height: dims.height,
        exportCategory: 'video',
        warnings,
      };
    }

    const useMp4 = config.outputFormat === 'mp4';
    const dims = computeVideoExportDimensions(
      video.videoWidth || 640,
      video.videoHeight || 360,
      config.targetWidth,
      config.rotationDeg
    );
    const fps = Math.max(10, Math.min(30, config.fps));
    const bitrateBps = kbpsToBps(config.videoBitrateKbps);
    const frameCount = Math.max(1, Math.round(clipDuration * fps));

    // Preflight actual WebCodecs VideoEncoder + AudioEncoder support for exact dimensions/fps/bitrate
    const validation = await validateVideoExportConfiguration({
      width: dims.width,
      height: dims.height,
      fps,
      bitrateKbps: config.videoBitrateKbps,
      outputFormat: config.outputFormat,
      includeAudio: config.includeAudio,
      rotationDeg: config.rotationDeg,
    });

    if (!validation.supported || !validation.selectedVideoCodec) {
      throw new MediaExportError({
        code: 'UNSUPPORTED_VIDEO_CONFIG',
        stage: 'VideoEncoder.isConfigSupported',
        message:
          validation.reason ||
          `Browser does not support ${config.outputFormat.toUpperCase()} encoding at ${dims.width}×${dims.height} @ ${fps} fps.`,
        technicalDetails: `Stage: VideoEncoder.isConfigSupported | Format: ${config.outputFormat.toUpperCase()} | Dimensions: ${dims.width}×${dims.height} | FPS: ${fps} | Bitrate: ${bitrateBps} bps`,
      });
    }

    const selectedVideoCodec = validation.selectedVideoCodec;
    const hardwareAcceleration = validation.hardwareAcceleration ?? 'no-preference';

    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context for video encoding.');

    let preparedAudio: Awaited<ReturnType<typeof prepareClipAudioTrack>> = null;
    if (config.includeAudio) {
      preparedAudio = await prepareClipAudioTrack({
        videoBlob,
        startSec,
        endSec,
        useMp4,
        warnings,
      });
    }

    // Create fresh isolated muxer, target, VideoEncoder, and AudioEncoder per export attempt
    let target:
      | InstanceType<typeof import('mp4-muxer').ArrayBufferTarget>
      | InstanceType<typeof import('webm-muxer').ArrayBufferTarget>;
    let muxer: {
      addVideoChunk: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => void;
      addAudioChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void;
      finalize: () => void;
    };

    if (useMp4) {
      const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
      const mp4Target = new ArrayBufferTarget();
      const mp4Muxer = new Muxer({
        target: mp4Target,
        fastStart: 'in-memory',
        video: { codec: 'avc', width: dims.width, height: dims.height, frameRate: fps },
        ...(preparedAudio
          ? {
              audio: {
                codec: 'aac',
                numberOfChannels: preparedAudio.audioChannels.length,
                sampleRate: preparedAudio.audioSampleRate,
              },
            }
          : {}),
      });
      target = mp4Target;
      muxer = mp4Muxer;
    } else {
      const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
      const webmTarget = new ArrayBufferTarget();
      const isVp9 = selectedVideoCodec.startsWith('vp09');
      const webmMuxer = new Muxer({
        target: webmTarget,
        video: {
          codec: isVp9 ? 'V_VP9' : 'V_VP8',
          width: dims.width,
          height: dims.height,
          frameRate: fps,
        },
        ...(preparedAudio
          ? {
              audio: {
                codec: 'A_OPUS',
                numberOfChannels: preparedAudio.audioChannels.length,
                sampleRate: preparedAudio.audioSampleRate,
              },
            }
          : {}),
      });
      target = webmTarget;
      muxer = webmMuxer;
    }

    let attemptDisposed = false;
    let finalized = false;
    let currentFrameIndex = -1;
    let firstError: MediaExportError | null = null;
    const queueWaiters = new Set<() => void>();
    const wakeWaiters = () => {
      for (const cb of Array.from(queueWaiters)) cb();
    };
    const registerWaiter = (cb: () => void) => {
      queueWaiters.add(cb);
      return () => queueWaiters.delete(cb);
    };
    const isStopped = () => attemptDisposed || finalized || firstError !== null || Boolean(signal?.aborted);

    let videoEncoderRef: VideoEncoder | null = null;
    let audioEncoderRef: AudioEncoder | null = null;

    const recordFirstError = (err: unknown, stage: string): MediaExportError => {
      if (firstError) return firstError;
      firstError = normalizeMediaEncoderError(err, stage, {
        format: config.outputFormat,
        width: dims.width,
        height: dims.height,
        fps,
        bitrateBps,
        codec: selectedVideoCodec,
      });
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[N1 MediaStudio] First encoder failure captured:', {
          jobId: jobId ?? 'local',
          frameIndex: currentFrameIndex,
          stage: firstError.stage,
          code: firstError.code,
          message: firstError.message,
          videoEncoderState: videoEncoderRef?.state ?? 'uninitialized',
          videoQueueSize: videoEncoderRef?.encodeQueueSize ?? 0,
          audioEncoderState: audioEncoderRef?.state ?? 'none',
          audioQueueSize: audioEncoderRef?.encodeQueueSize ?? 0,
          closeReason: firstError.message,
          format: config.outputFormat,
          width: dims.width,
          height: dims.height,
          fps,
          bitrateBps,
          codec: selectedVideoCodec,
        });
      }
      wakeWaiters();
      return firstError;
    };

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (attemptDisposed || finalized || firstError || signal?.aborted) return;
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          recordFirstError(err, 'muxer.addVideoChunk');
        }
      },
      error: e => {
        if (attemptDisposed) return;
        recordFirstError(e, 'VideoEncoder.onerror');
      },
    });
    videoEncoderRef = videoEncoder;
    videoEncoder.ondequeue = wakeWaiters;

    let audioEncoder: AudioEncoder | null = null;
    if (preparedAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          if (attemptDisposed || finalized || firstError || signal?.aborted) return;
          try {
            muxer.addAudioChunk(chunk, meta);
          } catch (err) {
            recordFirstError(err, 'muxer.addAudioChunk');
          }
        },
        error: e => {
          if (attemptDisposed) return;
          recordFirstError(e, 'AudioEncoder.onerror');
        },
      });
      audioEncoderRef = audioEncoder;
      audioEncoder.ondequeue = wakeWaiters;
    }

    try {
      try {
        videoEncoder.configure({
          codec: selectedVideoCodec,
          width: dims.width,
          height: dims.height,
          bitrate: bitrateBps,
          framerate: fps,
          hardwareAcceleration,
        });
      } catch (err) {
        throw recordFirstError(err, 'VideoEncoder.configure');
      }

      if (audioEncoder && preparedAudio) {
        try {
          audioEncoder.configure({
            codec: preparedAudio.audioCodec,
            numberOfChannels: preparedAudio.audioChannels.length,
            sampleRate: preparedAudio.audioSampleRate,
            bitrate: 128_000,
          });
        } catch (err) {
          throw recordFirstError(err, 'AudioEncoder.configure');
        }
      }

      // Allow any synchronous/immediate microtask encoder configuration failure to surface first
      await Promise.resolve();
      if (firstError) throw firstError;
      if (videoEncoder.state !== 'configured') {
        throw recordFirstError(
          new Error(`VideoEncoder entered "${videoEncoder.state}" state immediately after configure.`),
          'VideoEncoder.configureState'
        );
      }
      if (audioEncoder && audioEncoder.state !== 'configured') {
        throw recordFirstError(
          new Error(`AudioEncoder entered "${audioEncoder.state}" state immediately after configure.`),
          'AudioEncoder.configureState'
        );
      }

      const frameDurationUs = Math.round(1_000_000 / fps);

      for (let i = 0; i < frameCount; i++) {
        currentFrameIndex = i;
        if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
        if (firstError) throw firstError;

        await waitForEncoderQueueCapacity({
          getQueueSize: () => videoEncoder.encodeQueueSize,
          maxQueueSize: MAX_VIDEO_ENCODE_QUEUE,
          isStopped,
          registerWaiter,
          signal,
        });

        if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
        if (firstError) throw firstError;
        if (videoEncoder.state !== 'configured') {
          throw recordFirstError(
            new Error(`VideoEncoder closed before frame ${i + 1} (${videoEncoder.state}).`),
            'VideoEncoder.preFrame'
          );
        }

        const t = startSec + i / fps;
        await seekVideoToTime(video, t, signal);
        if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
        if (firstError) throw firstError;
        if (videoEncoder.state !== 'configured') {
          throw recordFirstError(
            new Error(`VideoEncoder closed while seeking frame ${i + 1}.`),
            'VideoEncoder.postSeek'
          );
        }

        drawRotatedVideoFrame(ctx, video, dims.width, dims.height, config.rotationDeg);
        const vf = new VideoFrame(canvas, {
          timestamp: Math.round((i * 1_000_000) / fps),
          duration: frameDurationUs,
        });
        try {
          if (videoEncoder.state !== 'configured' || firstError) {
            throw recordFirstError(
              new Error(`VideoEncoder closed prior to submitting frame ${i + 1}.`),
              'VideoEncoder.preEncode'
            );
          }
          videoEncoder.encode(vf, { keyFrame: i === 0 || i % fps === 0 });
        } catch (err) {
          throw recordFirstError(err, 'VideoEncoder.encode');
        } finally {
          vf.close();
        }

        onProgress?.(
          ((i + 1) / frameCount) * 0.85,
          `Encoding ${useMp4 ? 'MP4' : 'WebM'} frame ${i + 1}/${frameCount}...`
        );

        // Keep browser main thread responsive during multi-second HD exports on 8 GB laptops
        if (i % 2 === 1) {
          await nextEventLoopTurn();
        }
      }

      if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
      if (firstError) throw firstError;

      if (audioEncoder && preparedAudio) {
        onProgress?.(0.9, `Muxing ${useMp4 ? 'AAC' : 'Opus'} audio track...`);
        await feedAndFlushPlanarAudio({
          audioEncoder,
          audioChannels: preparedAudio.audioChannels,
          audioSampleRate: preparedAudio.audioSampleRate,
          isStopped,
          recordFirstError,
          registerWaiter,
          signal,
        });
      }

      if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
      if (firstError) throw firstError;

      onProgress?.(0.96, `Finalizing ${useMp4 ? 'MP4' : 'WebM'} container...`);
      try {
        if (videoEncoder.state === 'configured') {
          await videoEncoder.flush();
        } else if (videoEncoder.state === 'closed' && !firstError) {
          throw recordFirstError(
            new Error('VideoEncoder closed unexpectedly before final flush.'),
            'VideoEncoder.preFlush'
          );
        }
      } catch (err) {
        throw recordFirstError(err, 'VideoEncoder.flush');
      }

      if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
      if (firstError) throw firstError;

      if (!finalized) {
        finalized = true;
        muxer.finalize();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      throw firstError ?? recordFirstError(err, 'transcodeVideoLocally');
    } finally {
      attemptDisposed = true;
      wakeWaiters();
      preparedAudio = null;
      try {
        if (videoEncoder.state !== 'closed') {
          videoEncoder.close();
        }
      } catch {
        // already closed
      }
      try {
        if (audioEncoder && audioEncoder.state !== 'closed') {
          audioEncoder.close();
        }
      } catch {
        // already closed
      }
    }

    const mimeType = useMp4 ? 'video/mp4' : 'video/webm';
    const ext = useMp4 ? 'mp4' : 'webm';
    const blob = new Blob([target.buffer], { type: mimeType });
    if (blob.size === 0) {
      throw new MediaExportError({
        code: 'EMPTY_OUTPUT',
        stage: 'muxer.finalize',
        message: 'Export finished without producing valid container bytes.',
        technicalDetails: `Stage: muxer.finalize | Empty output blob (${mimeType})`,
      });
    }

    const stem = filename.replace(/\.[^.]+$/, '') || 'video';
    onProgress?.(1, `${useMp4 ? 'MP4' : 'WebM'} export complete`);
    return {
      blob,
      filename: `${stem}-edited.${ext}`,
      mimeType,
      durationSec: clipDuration,
      inputBytes: videoBlob.size,
      outputBytes: blob.size,
      width: dims.width,
      height: dims.height,
      exportCategory: 'video',
      codecUsed: selectedVideoCodec,
      warnings,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    cleanup();
  }
}
