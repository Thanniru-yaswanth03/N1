export const MEDIA_MAX_INPUT_BYTES = 180 * 1024 * 1024;
export const MEDIA_LOW_MEM_INPUT_BYTES = 80 * 1024 * 1024;
export const MEDIA_MAX_GIF_DURATION_SEC = 12;
export const MEDIA_MAX_GIF_WIDTH_PX = 640;

export type AudioOutputFormat = 'wav' | 'mp3' | 'webm' | 'aac-m4a' | 'ogg';
export type VideoOutputFormat = 'mp4' | 'webm' | 'gif';
export type FrameImageFormat = 'png' | 'jpeg' | 'webp';

export interface MediaCapabilityReport {
  audioContext: boolean;
  offlineAudioContext: boolean;
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  mp4AvcSupported: boolean;
  mp4AacSupported: boolean;
  webmVp8Supported: boolean;
  webmVp9Supported: boolean;
  webmOpusSupported: boolean;
  mediaRecorderAudioFormats: AudioOutputFormat[];
  mediaRecorderVideoFormats: VideoOutputFormat[];
  microphoneApi: boolean;
  screenCaptureApi: boolean;
  supportedAudioOutputs: AudioOutputFormat[];
  supportedVideoOutputs: VideoOutputFormat[];
  disclosures: string[];
}

export interface MediaInspectionMeta {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  containerSignature: string;
  mediaKind: 'audio' | 'video' | 'subtitle' | 'unknown';
  durationSec: number;
  width?: number;
  height?: number;
  sampleRate?: number;
  channels?: number;
  estimatedBitrateKbps?: number;
}

export interface AudioEditConfig {
  trimStartSec: number;
  trimEndSec: number;
  volumeMultiplier: number;
  normalizePeak: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  outputFormat: AudioOutputFormat;
  sampleRate: 22050 | 44100 | 48000;
  bitrateKbps: 96 | 128 | 192 | 256 | 320;
  channels: 1 | 2;
}

export interface VideoEditConfig {
  trimStartSec: number;
  trimEndSec: number;
  outputFormat: VideoOutputFormat;
  targetWidth: 'original' | 1920 | 1280 | 854 | 640;
  fps: 30 | 24 | 15 | 10;
  rotationDeg: 0 | 90 | 180 | 270;
  videoBitrateKbps: number;
  includeAudio: boolean;
  frameExportFormat: FrameImageFormat;
  frameExportTimeSec: number;
}

export interface SubtitleCue {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface MediaExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  durationSec: number;
  inputBytes: number;
  outputBytes: number;
  width?: number;
  height?: number;
  exportCategory?: 'audio' | 'video' | 'frame';
  codecUsed?: string;
  warnings: string[];
}

export interface VideoExportConfigValidation {
  supported: boolean;
  videoSupported: boolean;
  audioSupported: boolean;
  width: number;
  height: number;
  fps: number;
  bitrateBps: number;
  outputFormat: VideoOutputFormat;
  selectedVideoCodec?: string;
  selectedAudioCodec?: string;
  hardwareAcceleration?: 'no-preference' | 'prefer-hardware' | 'prefer-software';
  reason?: string;
  warnings: string[];
}

export interface MediaJobFailureState {
  jobId: string;
  jobType: 'video' | 'audio' | 'frame' | 'extract-audio';
  requestedFormat?: VideoOutputFormat | AudioOutputFormat;
  title: string;
  summary: string;
  technicalDetails: string;
  canRetry: boolean;
  canExportWebm: boolean;
}
