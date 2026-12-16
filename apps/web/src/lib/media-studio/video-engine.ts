import {
  decodeAudioBufferFromBlob,
  encodeProcessedAudioChannels,
} from './audio-engine';
import {
  MEDIA_MAX_GIF_DURATION_SEC,
  MEDIA_MAX_GIF_WIDTH_PX,
  type AudioEditConfig,
  type FrameImageFormat,
  type MediaCapabilityReport,
  type MediaExportResult,
  type VideoEditConfig,
} from './types';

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

async function feedAndFlushPlanarAudio(
  audioEncoder: AudioEncoder,
  audioChannels: Float32Array[],
  audioSampleRate: number
): Promise<void> {
  const len = audioChannels[0]!.length;
  const nCh = audioChannels.length;
  for (let off = 0; off < len; off += 4096) {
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
    audioEncoder.encode(ad);
    ad.close();
  }
  await audioEncoder.flush();
}

async function openOffscreenVideo(blob: Blob): Promise<{
  video: HTMLVideoElement;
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

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanupListeners();
      resolve();
    };
    const onError = () => {
      cleanupListeners();
      reject(new Error('Failed to decode video metadata in browser.'));
    };
    const cleanupListeners = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
    video.load();
  });

  return {
    video,
    cleanup: () => {
      video.pause();
      video.removeAttribute('src');
      URL.revokeObjectURL(url);
    },
  };
}

async function seekVideoToTime(
  video: HTMLVideoElement,
  targetSec: number,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Video export cancelled', 'AbortError');
  }
  const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || 0.05) - 0.01), targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.005) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    const onAbort = () => {
      video.removeEventListener('seeked', onSeeked);
      reject(new DOMException('Video seek cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    video.addEventListener('seeked', onSeeked);
    video.currentTime = clamped;
  });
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
    throw new Error('Could not extract an audio track (this video may have no audio stream or uses an unsupported audio codec).');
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

export async function transcodeVideoLocally(params: {
  videoBlob: Blob;
  filename: string;
  config: VideoEditConfig;
  capabilityReport: MediaCapabilityReport;
  signal?: AbortSignal;
  onProgress?: (progress: number, message: string) => void;
}): Promise<MediaExportResult> {
  const { videoBlob, filename, config, capabilityReport, signal, onProgress } = params;
  if (signal?.aborted) throw new DOMException('Video processing cancelled', 'AbortError');

  const { video, cleanup } = await openOffscreenVideo(videoBlob);
  const canvas = document.createElement('canvas');

  try {
    const rawDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const startSec = Math.max(0, Math.min(rawDur - 0.05, config.trimStartSec));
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
        const t = startSec + (i / fps);
        await seekVideoToTime(video, t, signal);
        drawRotatedVideoFrame(ctx, video, dims.width, dims.height, config.rotationDeg);
        const imgData = ctx.getImageData(0, 0, dims.width, dims.height);
        const palette = quantize(imgData.data, 256);
        const indexed = applyPalette(imgData.data, palette);
        gif.writeFrame(indexed, dims.width, dims.height, { palette, delay: delayMs });
        onProgress?.((i + 1) / frameCount, `Encoding GIF frame ${i + 1}/${frameCount}...`);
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
        warnings,
      };
    }

    const useMp4 = config.outputFormat === 'mp4';
    const hasWebCodecs = useMp4
      ? capabilityReport.mp4AvcSupported
      : capabilityReport.webmVp8Supported || capabilityReport.webmVp9Supported;

    if (!hasWebCodecs || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      throw new Error(
        `Browser WebCodecs VideoEncoder does not support "${
          useMp4 ? 'avc1.42E01E (MP4)' : 'VP8/VP9 (WebM)'
        }" in this runtime. Try GIF export, WebM, or a browser with WebCodecs enabled.`
      );
    }

    const dims = computeVideoExportDimensions(
      video.videoWidth || 640,
      video.videoHeight || 360,
      config.targetWidth,
      config.rotationDeg
    );
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context for video encoding.');

    const fps = Math.max(10, Math.min(30, config.fps));
    const frameCount = Math.max(1, Math.round(clipDuration * fps));
    const bitrateBps = Math.max(250_000, Math.min(8_000_000, config.videoBitrateKbps * 1000));

    // Optional decoded audio track matching trimmed window
    let audioChannels: Float32Array[] | null = null;
    let audioSampleRate = 48000;
    if (config.includeAudio && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
      try {
        const decoded = await decodeAudioBufferFromBlob(videoBlob);
        audioSampleRate = decoded.sampleRate;
        const startSamp = Math.floor(startSec * audioSampleRate);
        const endSamp = Math.min(
          decoded.channels[0]?.length ?? 0,
          Math.max(startSamp + 1, Math.floor(endSec * audioSampleRate))
        );
        const chCount = decoded.channels.length >= 2 ? 2 : 1;
        const audioCodecStr = useMp4 ? 'mp4a.40.2' : 'opus';
        const aSup = await AudioEncoder.isConfigSupported({
          codec: audioCodecStr,
          sampleRate: audioSampleRate,
          numberOfChannels: chCount,
          bitrate: 128_000,
        });
        if (aSup.supported && endSamp > startSamp) {
          audioChannels = decoded.channels
            .slice(0, chCount)
            .map(c => c.subarray(startSamp, endSamp));
        }
      } catch {
        warnings.push('No decodable audio stream found; exported video-only clip.');
      }
    }

    let videoEncoder: VideoEncoder | null = null;
    let audioEncoder: AudioEncoder | null = null;

    if (useMp4) {
      const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        fastStart: 'in-memory',
        video: { codec: 'avc', width: dims.width, height: dims.height, frameRate: fps },
        ...(audioChannels
          ? {
              audio: {
                codec: 'aac',
                numberOfChannels: audioChannels.length,
                sampleRate: audioSampleRate,
              },
            }
          : {}),
      });

      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: e => {
          throw e;
        },
      });
      videoEncoder.configure({
        codec: 'avc1.42E01E',
        width: dims.width,
        height: dims.height,
        bitrate: bitrateBps,
        framerate: fps,
      });

      if (audioChannels) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: e => {
            throw e;
          },
        });
        audioEncoder.configure({
          codec: 'mp4a.40.2',
          numberOfChannels: audioChannels.length,
          sampleRate: audioSampleRate,
          bitrate: 128_000,
        });
      }

      try {
        for (let i = 0; i < frameCount; i++) {
          if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
          const t = startSec + i / fps;
          await seekVideoToTime(video, t, signal);
          drawRotatedVideoFrame(ctx, video, dims.width, dims.height, config.rotationDeg);
          const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1_000_000) / fps) });
          try {
            videoEncoder.encode(vf, { keyFrame: i % fps === 0 });
          } finally {
            vf.close();
          }
          onProgress?.(((i + 1) / frameCount) * 0.85, `Encoding MP4 frame ${i + 1}/${frameCount}...`);
        }

        if (audioEncoder && audioChannels) {
          onProgress?.(0.9, 'Muxing AAC audio track...');
          await feedAndFlushPlanarAudio(audioEncoder, audioChannels, audioSampleRate);
        }
        await videoEncoder.flush();
        muxer.finalize();
      } finally {
        try {
          videoEncoder.close();
        } catch {
          // already closed
        }
        try {
          audioEncoder?.close();
        } catch {
          // already closed
        }
      }

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      const stem = filename.replace(/\.[^.]+$/, '') || 'video';
      onProgress?.(1, 'MP4 export complete');
      return {
        blob,
        filename: `${stem}-edited.mp4`,
        mimeType: 'video/mp4',
        durationSec: clipDuration,
        inputBytes: videoBlob.size,
        outputBytes: blob.size,
        width: dims.width,
        height: dims.height,
        warnings,
      };
    }

    // WebM path (VP8/VP9 + Opus)
    const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
    const target = new ArrayBufferTarget();
    const useVp9 = capabilityReport.webmVp9Supported && !capabilityReport.webmVp8Supported;
    const muxer = new Muxer({
      target,
      video: {
        codec: useVp9 ? 'V_VP9' : 'V_VP8',
        width: dims.width,
        height: dims.height,
        frameRate: fps,
      },
      ...(audioChannels
        ? {
            audio: {
              codec: 'A_OPUS',
              numberOfChannels: audioChannels.length,
              sampleRate: audioSampleRate,
            },
          }
        : {}),
    });

    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: e => {
        throw e;
      },
    });
    videoEncoder.configure({
      codec: useVp9 ? 'vp09.00.10.08' : 'vp8',
      width: dims.width,
      height: dims.height,
      bitrate: bitrateBps,
      framerate: fps,
    });

    if (audioChannels) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: e => {
          throw e;
        },
      });
      audioEncoder.configure({
        codec: 'opus',
        numberOfChannels: audioChannels.length,
        sampleRate: audioSampleRate,
        bitrate: 128_000,
      });
    }

    try {
      for (let i = 0; i < frameCount; i++) {
        if (signal?.aborted) throw new DOMException('Video export cancelled', 'AbortError');
        const t = startSec + i / fps;
        await seekVideoToTime(video, t, signal);
        drawRotatedVideoFrame(ctx, video, dims.width, dims.height, config.rotationDeg);
        const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1_000_000) / fps) });
        try {
          videoEncoder.encode(vf, { keyFrame: i % fps === 0 });
        } finally {
          vf.close();
        }
        onProgress?.(((i + 1) / frameCount) * 0.85, `Encoding WebM frame ${i + 1}/${frameCount}...`);
      }

      if (audioEncoder && audioChannels) {
        onProgress?.(0.9, 'Muxing Opus audio track...');
        await feedAndFlushPlanarAudio(audioEncoder, audioChannels, audioSampleRate);
      }
      await videoEncoder.flush();
      muxer.finalize();
    } finally {
      try {
        videoEncoder.close();
      } catch {
        // already closed
      }
      try {
        audioEncoder?.close();
      } catch {
        // already closed
      }
    }

    const blob = new Blob([target.buffer], { type: 'video/webm' });
    const stem = filename.replace(/\.[^.]+$/, '') || 'video';
    onProgress?.(1, 'WebM export complete');
    return {
      blob,
      filename: `${stem}-edited.webm`,
      mimeType: 'video/webm',
      durationSec: clipDuration,
      inputBytes: videoBlob.size,
      outputBytes: blob.size,
      width: dims.width,
      height: dims.height,
      warnings,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    cleanup();
  }
}
