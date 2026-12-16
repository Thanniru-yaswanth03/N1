import type {
  AudioOutputFormat,
  MediaCapabilityReport,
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
    try {
      const avc = await VideoEncoder.isConfigSupported({
        codec: 'avc1.42E01E',
        width: 640,
        height: 360,
        bitrate: 800_000,
        framerate: 30,
      });
      mp4AvcSupported = Boolean(avc.supported);
    } catch {
      mp4AvcSupported = false;
    }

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
        codec: 'vp09.00.10.08',
        width: 640,
        height: 360,
        bitrate: 800_000,
        framerate: 30,
      });
      webmVp9Supported = Boolean(vp9.supported);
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
  if (mp4AvcSupported || mediaRecorderVideoFormats.includes('mp4')) {
    supportedVideoOutputs.unshift('mp4');
  }
  if (webmVp8Supported || webmVp9Supported || mediaRecorderVideoFormats.includes('webm')) {
    supportedVideoOutputs.splice(mp4AvcSupported ? 1 : 0, 0, 'webm');
  }

  const microphoneApi = Boolean(
    isBrowser && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
  );
  const screenCaptureApi = Boolean(
    isBrowser && typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia
  );

  const disclosures: string[] = [
    'All audio, video, frame, recording, and subtitle workflows process 100% locally using native Web Audio, WebCodecs/MediaRecorder, and MIT/LGPL encoders (no COOP/COEP headers required).',
  ];
  if (!mp4AvcSupported && !mediaRecorderVideoFormats.includes('mp4')) {
    disclosures.push(
      'H.264 MP4 VideoEncoder is unavailable in this browser runtime; WebM (VP8/VP9) and animated GIF remain available.'
    );
  }
  if (!mediaRecorderAudioFormats.includes('ogg')) {
    disclosures.push(
      'Native OGG Opus encoding via MediaRecorder is unavailable on this browser; WAV, MP3, WebM, and/or M4A-AAC remain exposed cleanly.'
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
