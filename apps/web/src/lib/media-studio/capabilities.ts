import type {
  AudioOutputFormat,
  MediaCapabilityReport,
  VideoExportConfigValidation,
  VideoOutputFormat,
} from './types';

function safeIsMediaRecorderSupported(mime: string): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return false;
  try {
    return MediaRecorder.isTypeSupported(mime);
  } catch {
    return false;
  }
}

/**
 * Selects ordered H.264/AVC codec strings whose profile level legally supports the
 * target macroblock count and macroblock-per-second rate (e.g. Level 4.0+ for 1920x1080).
 */
export function selectH264CodecCandidates(
  width: number,
  height: number,
  fps: number
): string[] {
  const macroblocks = Math.ceil(Math.max(2, width) / 16) * Math.ceil(Math.max(2, height) / 16);
  const mbRate = macroblocks * Math.max(1, fps);

  const levels: Array<{ hex: string; maxMb: number; maxRate: number }> = [
    { hex: '1E', maxMb: 1620, maxRate: 40_500 }, // L3.0 (SD / 720x576)
    { hex: '1F', maxMb: 3600, maxRate: 108_000 }, // L3.1 (720p)
    { hex: '28', maxMb: 8192, maxRate: 245_760 }, // L4.0 (1080p @ <= 30fps)
    { hex: '29', maxMb: 8192, maxRate: 245_760 }, // L4.1
    { hex: '2A', maxMb: 8704, maxRate: 522_240 }, // L4.2 (1080p @ <= 60fps)
    { hex: '32', maxMb: 22080, maxRate: 589_824 }, // L5.0
    { hex: '33', maxMb: 36864, maxRate: 983_040 }, // L5.1 (4K)
  ];

  const minIdx = levels.findIndex(lvl => macroblocks <= lvl.maxMb && mbRate <= lvl.maxRate);
  const startIdx = minIdx >= 0 ? minIdx : levels.length - 1;
  const eligible = levels.slice(startIdx, Math.min(levels.length, startIdx + 3));

  const candidates: string[] = [];
  for (const lvl of eligible) {
    // Baseline, Main, and High profiles ordered cleanly for wide Windows/macOS support
    candidates.push(`avc1.42E0${lvl.hex}`, `avc1.4D40${lvl.hex}`, `avc1.6400${lvl.hex}`);
  }
  return candidates;
}

export function selectWebmCodecCandidates(width: number, height: number, fps: number): string[] {
  const pixels = width * height;
  const pps = pixels * fps;
  const vp9Level =
    pixels <= 921_600 && pps <= 27_648_000
      ? 'vp09.00.31.08'
      : pixels <= 2_228_224 && pps <= 66_846_720
        ? 'vp09.00.40.08'
        : 'vp09.00.41.08';
  return ['vp8', vp9Level, 'vp09.00.10.08'];
}

export function kbpsToBps(kbps: number): number {
  const safe = Number.isFinite(kbps) ? kbps : 1200;
  return Math.max(250_000, Math.min(12_000_000, Math.round(safe * 1000)));
}

export async function validateVideoExportConfiguration(params: {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  outputFormat: VideoOutputFormat;
  includeAudio: boolean;
  rotationDeg?: 0 | 90 | 180 | 270;
}): Promise<VideoExportConfigValidation> {
  const width = Math.max(2, Math.round(params.width) & ~1);
  const height = Math.max(2, Math.round(params.height) & ~1);
  const fps = Number.isFinite(params.fps) ? Math.max(5, Math.min(60, Math.round(params.fps))) : 24;
  const bitrateBps = kbpsToBps(params.bitrateKbps);
  const warnings: string[] = [];

  if (!Number.isFinite(params.width) || !Number.isFinite(params.height) || params.width < 2 || params.height < 2) {
    return {
      supported: false,
      videoSupported: false,
      audioSupported: false,
      width,
      height,
      fps,
      bitrateBps,
      outputFormat: params.outputFormat,
      reason: 'Invalid source video dimensions (must be at least 2×2 pixels).',
      warnings,
    };
  }

  if (params.outputFormat === 'gif') {
    return {
      supported: true,
      videoSupported: true,
      audioSupported: false,
      width,
      height,
      fps: Math.min(15, Math.max(5, fps)),
      bitrateBps,
      outputFormat: 'gif',
      selectedVideoCodec: 'GIF89a',
      warnings,
    };
  }

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supported: false,
      videoSupported: false,
      audioSupported: false,
      width,
      height,
      fps,
      bitrateBps,
      outputFormat: params.outputFormat,
      reason: 'WebCodecs VideoEncoder is not available in this browser runtime.',
      warnings,
    };
  }

  const codecs =
    params.outputFormat === 'mp4'
      ? selectH264CodecCandidates(width, height, fps)
      : selectWebmCodecCandidates(width, height, fps);

  const accelModes: Array<'no-preference' | 'prefer-software'> = [
    'no-preference',
    'prefer-software',
  ];

  let selectedVideoCodec: string | undefined;
  let selectedAccel: 'no-preference' | 'prefer-software' | undefined;

  for (const accel of accelModes) {
    for (const codec of codecs) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate: bitrateBps,
          framerate: fps,
          hardwareAcceleration: accel,
        });
        if (res.supported) {
          selectedVideoCodec = res.config?.codec ?? codec;
          selectedAccel = accel;
          break;
        }
      } catch {
        // Probe next candidate cleanly
      }
    }
    if (selectedVideoCodec) break;
  }

  if (!selectedVideoCodec) {
    return {
      supported: false,
      videoSupported: false,
      audioSupported: false,
      width,
      height,
      fps,
      bitrateBps,
      outputFormat: params.outputFormat,
      reason:
        params.outputFormat === 'mp4'
          ? `Browser H.264 VideoEncoder does not support ${width}×${height} at ${fps} fps (${Math.round(
              bitrateBps / 1000
            )} kbps). Try WebM export or downscale resolution.`
          : `Browser WebM VideoEncoder (VP8/VP9) does not support ${width}×${height} at ${fps} fps.`,
      warnings,
    };
  }

  let audioSupported = false;
  let selectedAudioCodec: string | undefined;
  if (params.includeAudio) {
    if (typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
      const aCodec = params.outputFormat === 'mp4' ? 'mp4a.40.2' : 'opus';
      try {
        const aRes = await AudioEncoder.isConfigSupported({
          codec: aCodec,
          sampleRate: 48_000,
          numberOfChannels: 2,
          bitrate: 128_000,
        });
        audioSupported = Boolean(aRes.supported);
        if (audioSupported) {
          selectedAudioCodec = aRes.config?.codec ?? aCodec;
        } else {
          warnings.push(
            `${params.outputFormat.toUpperCase()} audio codec (${aCodec}) is unsupported in this browser; export will omit audio.`
          );
        }
      } catch {
        warnings.push(
          `Audio encoder probe failed for ${params.outputFormat.toUpperCase()}; export will omit audio.`
        );
      }
    } else {
      warnings.push('WebCodecs AudioEncoder is unavailable; export will omit audio.');
    }
  }

  return {
    supported: true,
    videoSupported: true,
    audioSupported,
    width,
    height,
    fps,
    bitrateBps,
    outputFormat: params.outputFormat,
    selectedVideoCodec,
    selectedAudioCodec,
    hardwareAcceleration: selectedAccel,
    warnings,
  };
}

export async function probeMediaCapabilities(): Promise<MediaCapabilityReport> {
  const isBrowser = typeof window !== 'undefined';
  const audioContext = isBrowser && Boolean(window.AudioContext);
  const offlineAudioContext = isBrowser && Boolean(window.OfflineAudioContext);
  const webCodecsVideo = isBrowser && typeof VideoEncoder !== 'undefined';
  const webCodecsAudio = isBrowser && typeof AudioEncoder !== 'undefined';

  let mp4AvcSupported = false;
  let mp4AacSupported = false;
  let webmVp8Supported = false;
  let webmVp9Supported = false;
  let webmOpusSupported = false;

  if (webCodecsVideo) {
    // Check baseline AND HD (L4.0+) availability so capabilities are never overstated
    const mp4HdCheck = await validateVideoExportConfiguration({
      width: 1920,
      height: 1080,
      fps: 24,
      bitrateKbps: 1200,
      outputFormat: 'mp4',
      includeAudio: false,
    });
    const mp4SdCheck = mp4HdCheck.videoSupported
      ? mp4HdCheck
      : await validateVideoExportConfiguration({
          width: 640,
          height: 360,
          fps: 30,
          bitrateKbps: 800,
          outputFormat: 'mp4',
          includeAudio: false,
        });
    mp4AvcSupported = mp4SdCheck.videoSupported;

    try {
      const vp8 = await VideoEncoder.isConfigSupported({
        codec: 'vp8',
        width: 640,
        height: 360,
        bitrate: 800_000,
        framerate: 30,
      });
      webmVp8Supported = Boolean(vp8.supported);
    } catch {
      webmVp8Supported = false;
    }

    try {
      const vp9 = await VideoEncoder.isConfigSupported({
        codec: 'vp09.00.40.08',
        width: 1280,
        height: 720,
        bitrate: 1_200_000,
        framerate: 30,
      });
      if (vp9.supported) {
        webmVp9Supported = true;
      } else {
        const vp9Small = await VideoEncoder.isConfigSupported({
          codec: 'vp09.00.10.08',
          width: 640,
          height: 360,
          bitrate: 800_000,
          framerate: 30,
        });
        webmVp9Supported = Boolean(vp9Small.supported);
      }
    } catch {
      webmVp9Supported = false;
    }
  }

  if (webCodecsAudio) {
    try {
      const aac = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
      mp4AacSupported = Boolean(aac.supported);
    } catch {
      mp4AacSupported = false;
    }

    try {
      const opus = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
      webmOpusSupported = Boolean(opus.supported);
    } catch {
      webmOpusSupported = false;
    }
  }

  const mediaRecorderAudioFormats: AudioOutputFormat[] = [];
  if (safeIsMediaRecorderSupported('audio/webm;codecs=opus') || safeIsMediaRecorderSupported('audio/webm')) {
    mediaRecorderAudioFormats.push('webm');
  }
  if (safeIsMediaRecorderSupported('audio/ogg;codecs=opus') || safeIsMediaRecorderSupported('audio/ogg')) {
    mediaRecorderAudioFormats.push('ogg');
  }
  if (safeIsMediaRecorderSupported('audio/mp4')) {
    mediaRecorderAudioFormats.push('aac-m4a');
  }

  const mediaRecorderVideoFormats: VideoOutputFormat[] = [];
  if (safeIsMediaRecorderSupported('video/webm;codecs=vp8') || safeIsMediaRecorderSupported('video/webm')) {
    mediaRecorderVideoFormats.push('webm');
  }
  if (safeIsMediaRecorderSupported('video/mp4')) {
    mediaRecorderVideoFormats.push('mp4');
  }

  const supportedAudioOutputs: AudioOutputFormat[] = ['wav', 'mp3'];
  if (webmOpusSupported || mediaRecorderAudioFormats.includes('webm')) {
    supportedAudioOutputs.push('webm');
  }
  if (mp4AacSupported || mediaRecorderAudioFormats.includes('aac-m4a')) {
    supportedAudioOutputs.push('aac-m4a');
  }
  if (mediaRecorderAudioFormats.includes('ogg')) {
    supportedAudioOutputs.push('ogg');
  }

  const supportedVideoOutputs: VideoOutputFormat[] = ['gif'];
  if (mp4AvcSupported) {
    supportedVideoOutputs.unshift('mp4');
  }
  if (webmVp8Supported || webmVp9Supported) {
    supportedVideoOutputs.splice(mp4AvcSupported ? 1 : 0, 0, 'webm');
  }

  const microphoneApi = Boolean(
    isBrowser && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
  );
  const screenCaptureApi = Boolean(
    isBrowser && typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia
  );

  const disclosures: string[] = [
    'All processing stays local in your browser. Actual video codec support depends on your chosen resolution, frame rate, bitrate, and hardware/OS codecs.',
  ];
  if (!mp4AvcSupported) {
    disclosures.push(
      'WebCodecs H.264 MP4 VideoEncoder is unavailable for this browser; WebM (VP8/VP9) and animated GIF remain available.'
    );
  } else if (!mp4AacSupported) {
    disclosures.push(
      'WebCodecs AAC (mp4a.40.2) encoding is unavailable; MP4 exports will omit audio or use WebM Opus for audio tracks.'
    );
  }
  if (!mediaRecorderAudioFormats.includes('ogg')) {
    disclosures.push(
      'Direct OGG Opus audio encoding is unavailable in this browser runtime.'
    );
  }

  return {
    audioContext,
    offlineAudioContext,
    webCodecsVideo,
    webCodecsAudio,
    mp4AvcSupported,
    mp4AacSupported,
    webmVp8Supported,
    webmVp9Supported,
    webmOpusSupported,
    mediaRecorderAudioFormats,
    mediaRecorderVideoFormats,
    microphoneApi,
    screenCaptureApi,
    supportedAudioOutputs,
    supportedVideoOutputs,
    disclosures,
  };
}
