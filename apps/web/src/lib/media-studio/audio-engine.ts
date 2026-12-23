import {
  type AudioEditConfig,
  type AudioOutputFormat,
  type MediaCapabilityReport,
  type MediaExportResult,
} from './types';

export function inspectMediaSignature(
  bytes: Uint8Array,
  filename: string,
  mimeType: string
): {
  containerSignature: string;
  mediaKind: 'audio' | 'video' | 'subtitle' | 'unknown';
} {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.srt') || lower.endsWith('.vtt') || mimeType === 'text/vtt') {
    return { containerSignature: lower.endsWith('.vtt') ? 'WebVTT Subtitle' : 'SubRip SRT', mediaKind: 'subtitle' };
  }

  if (bytes.length >= 12) {
    const ascii4 = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
    const ascii8_12 = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
    if (ascii4 === 'RIFF' && ascii8_12 === 'WAVE') {
      return { containerSignature: 'RIFF/WAVE', mediaKind: 'audio' };
    }
    if (ascii4 === 'fLaC') {
      return { containerSignature: 'FLAC', mediaKind: 'audio' };
    }
    if (ascii4 === 'OggS') {
      return { containerSignature: 'OggS', mediaKind: lower.endsWith('.ogv') ? 'video' : 'audio' };
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return {
        containerSignature: 'EBML (WebM/Matroska)',
        mediaKind: mimeType.startsWith('audio/') || lower.endsWith('.weba') ? 'audio' : 'video',
      };
    }
    const ftyp = String.fromCharCode(bytes[4]!, bytes[5]!, bytes[6]!, bytes[7]!);
    if (ftyp === 'ftyp') {
      const isAudioOnly = lower.endsWith('.m4a') || lower.endsWith('.aac') || mimeType.startsWith('audio/');
      return {
        containerSignature: 'ISO BMFF (MP4/M4A)',
        mediaKind: isAudioOnly ? 'audio' : 'video',
      };
    }
  }

  if (
    bytes.length >= 3 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0))
  ) {
    return { containerSignature: 'MPEG/ID3 MP3', mediaKind: 'audio' };
  }

  if (mimeType.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi|m4v)$/i.test(lower)) {
    return { containerSignature: 'Video Container', mediaKind: 'video' };
  }
  if (mimeType.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/i.test(lower)) {
    return { containerSignature: 'Audio Stream', mediaKind: 'audio' };
  }
  return { containerSignature: 'Unknown Binary', mediaKind: 'unknown' };
}

export function computeWaveformPeaks(channelData: Float32Array, buckets = 160): number[] {
  if (!channelData || channelData.length === 0 || buckets <= 0) {
    return [];
  }
  const safeBuckets = Math.min(buckets, channelData.length);
  const blockSize = Math.max(1, Math.floor(channelData.length / safeBuckets));
  const peaks: number[] = [];
  for (let i = 0; i < safeBuckets; i++) {
    const start = i * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let maxAbs = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(channelData[j]!);
      if (abs > maxAbs) maxAbs = abs;
    }
    peaks.push(Number(Math.min(1, maxAbs).toFixed(4)));
  }
  return peaks;
}

export function applyGainNormalizeAndFadesToSamples(
  inputChannels: Float32Array[],
  sampleRate: number,
  config: Pick<
    AudioEditConfig,
    'trimStartSec' | 'trimEndSec' | 'volumeMultiplier' | 'normalizePeak' | 'fadeInSec' | 'fadeOutSec' | 'channels'
  >
): { channels: Float32Array[]; durationSec: number } {
  if (inputChannels.length === 0 || !inputChannels[0] || sampleRate <= 0) {
    throw new Error('Cannot process empty audio channels.');
  }

  const totalFrames = inputChannels[0].length;
  const startFrame = Math.max(0, Math.min(totalFrames - 1, Math.floor(config.trimStartSec * sampleRate)));
  const rawEndFrame = config.trimEndSec > 0 ? Math.floor(config.trimEndSec * sampleRate) : totalFrames;
  const endFrame = Math.max(startFrame + 1, Math.min(totalFrames, rawEndFrame));
  const outLength = endFrame - startFrame;
  if (outLength <= 0) {
    throw new Error('Audio trim range produces zero samples.');
  }

  // Remap mono/stereo target channel count cleanly
  const targetChannelCount = config.channels === 1 ? 1 : 2;
  const outChannels: Float32Array[] = Array.from(
    { length: targetChannelCount },
    () => new Float32Array(outLength)
  );

  for (let i = 0; i < outLength; i++) {
    const srcIdx = startFrame + i;
    if (targetChannelCount === 1) {
      let sum = 0;
      for (let ch = 0; ch < inputChannels.length; ch++) {
        sum += inputChannels[ch]![srcIdx] ?? 0;
      }
      outChannels[0]![i] = sum / inputChannels.length;
    } else {
      const left = inputChannels[0]![srcIdx] ?? 0;
      const right = (inputChannels[1] ?? inputChannels[0])![srcIdx] ?? left;
      outChannels[0]![i] = left;
      outChannels[1]![i] = right;
    }
  }

  // Optional peak normalization toward -1.0 dBFS (0.891)
  let peak = 0;
  for (let ch = 0; ch < outChannels.length; ch++) {
    const arr = outChannels[ch]!;
    for (let i = 0; i < arr.length; i++) {
      const v = Math.abs(arr[i]!);
      if (v > peak) peak = v;
    }
  }
  const normGain = config.normalizePeak && peak > 1e-6 ? 0.891 / peak : 1;
  const totalGain = normGain * Math.max(0, Math.min(4, config.volumeMultiplier));

  const fadeInSamples = Math.min(outLength, Math.max(0, Math.round(config.fadeInSec * sampleRate)));
  const fadeOutSamples = Math.min(outLength, Math.max(0, Math.round(config.fadeOutSec * sampleRate)));

  for (let ch = 0; ch < outChannels.length; ch++) {
    const arr = outChannels[ch]!;
    for (let i = 0; i < outLength; i++) {
      let env = 1;
      if (fadeInSamples > 0 && i < fadeInSamples) {
        env *= i / fadeInSamples;
      }
      if (fadeOutSamples > 0 && i >= outLength - fadeOutSamples) {
        const rem = outLength - 1 - i;
        env *= Math.max(0, rem / fadeOutSamples);
      }
      const scaled = arr[i]! * totalGain * env;
      arr[i] = Math.max(-1, Math.min(1, scaled));
    }
  }

  return {
    channels: outChannels,
    durationSec: Number((outLength / sampleRate).toFixed(3)),
  };
}

export function encodeWavPcm16(channels: Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = Math.max(1, channels.length);
  const numSamples = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch]![i] ?? 0));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767), true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

export async function encodeMp3FromFloat32(
  channels: Float32Array[],
  sampleRate: number,
  bitrateKbps: number,
  onProgress?: (ratio: number) => void
): Promise<Uint8Array> {
  const lameMod = (await import('@breezystack/lamejs')) as unknown as {
    Mp3Encoder?: typeof import('@breezystack/lamejs').Mp3Encoder;
    default?: { Mp3Encoder?: typeof import('@breezystack/lamejs').Mp3Encoder };
  };
  const Mp3EncoderCtor = lameMod.Mp3Encoder ?? lameMod.default?.Mp3Encoder;
  if (!Mp3EncoderCtor) {
    throw new Error('Failed to load MP3 encoder module.');
  }

  const numChannels = channels.length >= 2 ? 2 : 1;
  const leftF = channels[0]!;
  const rightF = numChannels === 2 ? channels[1]! : undefined;
  const len = leftF.length;

  const toInt16 = (arr: Float32Array) => {
    const out = new Int16Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const s = Math.max(-1, Math.min(1, arr[i]!));
      out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    }
    return out;
  };

  const left16 = toInt16(leftF);
  const right16 = rightF ? toInt16(rightF) : undefined;

  const encoder = new Mp3EncoderCtor(numChannels, sampleRate, bitrateKbps);
  const chunks: Uint8Array[] = [];
  const block = 1152;
  for (let i = 0; i < len; i += block) {
    const lSlice = left16.subarray(i, i + block);
    const rSlice = right16 ? right16.subarray(i, i + block) : undefined;
    const encoded = encoder.encodeBuffer(lSlice, rSlice);
    if (encoded.length > 0) chunks.push(encoded);
    if (i % (block * 40) === 0) {
      onProgress?.(Math.min(0.95, i / Math.max(1, len)));
    }
  }
  const flushed = encoder.flush();
  if (flushed.length > 0) chunks.push(flushed);

  const totalBytes = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const joined = new Uint8Array(totalBytes);
  let pos = 0;
  for (const c of chunks) {
    joined.set(c, pos);
    pos += c.byteLength;
  }
  onProgress?.(1);
  return joined;
}

export async function resampleChannelsOffline(
  sourceChannels: Float32Array[],
  sourceSampleRate: number,
  targetSampleRate: number
): Promise<Float32Array[]> {
  if (sourceSampleRate === targetSampleRate) return sourceChannels;
  if (typeof OfflineAudioContext === 'undefined') {
    throw new Error('OfflineAudioContext is required to resample audio sample rates in this browser.');
  }
  const srcLen = sourceChannels[0]?.length ?? 0;
  const targetLen = Math.max(1, Math.ceil((srcLen * targetSampleRate) / sourceSampleRate));
  const offline = new OfflineAudioContext(sourceChannels.length, targetLen, targetSampleRate);
  const buffer = offline.createBuffer(sourceChannels.length, srcLen, sourceSampleRate);
  sourceChannels.forEach((ch, idx) => {
    const copy = new Float32Array(ch.length);
    copy.set(ch);
    buffer.copyToChannel(copy, idx);
  });
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return Array.from({ length: rendered.numberOfChannels }, (_, i) => rendered.getChannelData(i));
}

async function encodeAudioViaWebCodecsMuxer(params: {
  channels: Float32Array[];
  sampleRate: number;
  bitrateKbps: number;
  format: 'webm' | 'aac-m4a';
}): Promise<Uint8Array> {
  const { channels, sampleRate, bitrateKbps, format } = params;
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    throw new Error(`WebCodecs AudioEncoder is unavailable in this browser for ${format.toUpperCase()}.`);
  }

  const numberOfChannels = channels.length >= 2 ? 2 : 1;
  const length = channels[0]?.length ?? 0;
  const codec = format === 'aac-m4a' ? 'mp4a.40.2' : 'opus';
  const support = await AudioEncoder.isConfigSupported({
    codec,
    sampleRate,
    numberOfChannels,
    bitrate: bitrateKbps * 1000,
  });
  if (!support.supported) {
    throw new Error(`Browser AudioEncoder does not support "${codec}" at ${sampleRate} Hz.`);
  }

  if (format === 'aac-m4a') {
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      fastStart: 'in-memory',
      audio: { codec: 'aac', numberOfChannels, sampleRate },
    });

    let firstEncoderError: Error | null = null;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: e => {
        if (!firstEncoderError) {
          firstEncoderError = e instanceof Error ? e : new Error(String(e));
        }
      },
    });
    try {
      encoder.configure({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels,
        bitrate: bitrateKbps * 1000,
      });

      await feedPlanarAudioFrames(encoder, channels, numberOfChannels, sampleRate, length, () => firstEncoderError);
      if (firstEncoderError) throw firstEncoderError;
      await encoder.flush();
      if (firstEncoderError) throw firstEncoderError;
      muxer.finalize();
      return new Uint8Array(target.buffer);
    } finally {
      try {
        if (encoder.state !== 'closed') encoder.close();
      } catch {
        // ignore
      }
    }
  }

  const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    audio: { codec: 'A_OPUS', numberOfChannels, sampleRate },
  });
  let firstEncoderError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: e => {
      if (!firstEncoderError) {
        firstEncoderError = e instanceof Error ? e : new Error(String(e));
      }
    },
  });
  try {
    encoder.configure({
      codec: 'opus',
      sampleRate,
      numberOfChannels,
      bitrate: bitrateKbps * 1000,
    });

    await feedPlanarAudioFrames(encoder, channels, numberOfChannels, sampleRate, length, () => firstEncoderError);
    if (firstEncoderError) throw firstEncoderError;
    await encoder.flush();
    if (firstEncoderError) throw firstEncoderError;
    muxer.finalize();
    return new Uint8Array(target.buffer);
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore
    }
  }
}

async function feedPlanarAudioFrames(
  encoder: AudioEncoder,
  channels: Float32Array[],
  numberOfChannels: number,
  sampleRate: number,
  length: number,
  getError: () => Error | null
) {
  const chunkSize = 4096;
  for (let offset = 0; offset < length; offset += chunkSize) {
    const err = getError();
    if (err) throw err;
    if (encoder.state !== 'configured') {
      throw new Error('AudioEncoder closed before audio encoding completed.');
    }
    const frames = Math.min(chunkSize, length - offset);
    const planar = new Float32Array(frames * numberOfChannels);
    for (let ch = 0; ch < numberOfChannels; ch++) {
      planar.set(channels[ch]!.subarray(offset, offset + frames), ch * frames);
    }
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    try {
      encoder.encode(audioData);
    } finally {
      audioData.close();
    }
  }
}

export async function decodeAudioBufferFromBlob(blob: Blob): Promise<{
  channels: Float32Array[];
  sampleRate: number;
  durationSec: number;
  peaks: number[];
}> {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') {
    throw new Error('Web Audio API is required to decode audio in this browser.');
  }
  const ctx = new window.AudioContext();
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => {
      const ch = decoded.getChannelData(i);
      const copy = new Float32Array(ch.length);
      copy.set(ch);
      return copy;
    });
    return {
      channels,
      sampleRate: decoded.sampleRate,
      durationSec: Number(decoded.duration.toFixed(3)),
      peaks: computeWaveformPeaks(channels[0] ?? new Float32Array(0), 160),
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function encodeProcessedAudioChannels(params: {
  sourceChannels: Float32Array[];
  sourceSampleRate: number;
  sourceFilename: string;
  inputBytes: number;
  config: AudioEditConfig;
  capabilityReport: MediaCapabilityReport;
  signal?: AbortSignal;
  onProgress?: (progress: number, message: string) => void;
}): Promise<MediaExportResult> {
  const {
    sourceChannels,
    sourceSampleRate,
    sourceFilename,
    inputBytes,
    config,
    capabilityReport,
    signal,
    onProgress,
  } = params;

  if (signal?.aborted) {
    throw new DOMException('Audio processing cancelled', 'AbortError');
  }

  onProgress?.(0.15, 'Trimming, normalizing & applying fades...');
  const resampled = await resampleChannelsOffline(
    sourceChannels,
    sourceSampleRate,
    config.sampleRate
  );
  if (signal?.aborted) throw new DOMException('Audio processing cancelled', 'AbortError');

  const processed = applyGainNormalizeAndFadesToSamples(resampled, config.sampleRate, config);

  const stem = sourceFilename.replace(/\.[^.]+$/, '') || 'audio';
  const extMap: Record<AudioOutputFormat, { ext: string; mime: string }> = {
    wav: { ext: 'wav', mime: 'audio/wav' },
    mp3: { ext: 'mp3', mime: 'audio/mpeg' },
    webm: { ext: 'webm', mime: 'audio/webm' },
    'aac-m4a': { ext: 'm4a', mime: 'audio/mp4' },
    ogg: { ext: 'ogg', mime: 'audio/ogg' },
  };
  const chosen = extMap[config.outputFormat];
  let encodedBytes: Uint8Array;
  const warnings: string[] = [];

  if (config.outputFormat === 'wav') {
    onProgress?.(0.65, 'Encoding 16-bit PCM WAV...');
    encodedBytes = encodeWavPcm16(processed.channels, config.sampleRate);
  } else if (config.outputFormat === 'mp3') {
    onProgress?.(0.45, `Encoding MP3 (${config.bitrateKbps} kbps)...`);
    encodedBytes = await encodeMp3FromFloat32(
      processed.channels,
      config.sampleRate,
      config.bitrateKbps,
      ratio => onProgress?.(0.45 + ratio * 0.5, `Encoding MP3 (${config.bitrateKbps} kbps)...`)
    );
  } else if (config.outputFormat === 'webm' || config.outputFormat === 'aac-m4a') {
    if (!capabilityReport.supportedAudioOutputs.includes(config.outputFormat)) {
      throw new Error(
        `Browser does not support encoding ${config.outputFormat.toUpperCase()} natively. Select WAV, MP3, or a verified browser codec.`
      );
    }
    onProgress?.(0.55, `Encoding ${config.outputFormat.toUpperCase()} via WebCodecs...`);
    encodedBytes = await encodeAudioViaWebCodecsMuxer({
      channels: processed.channels,
      sampleRate: config.sampleRate,
      bitrateKbps: config.bitrateKbps,
      format: config.outputFormat,
    });
  } else {
    throw new Error(
      'Direct fast offline OGG Opus encoding without WebCodecs Ogg muxing is unsupported in this workflow; export WAV, MP3, WebM, or M4A instead, or record live via OGG MediaRecorder if supported.'
    );
  }

  onProgress?.(1, 'Audio export complete');
  const blob = new Blob([Uint8Array.from(encodedBytes)], { type: chosen.mime });
  return {
    blob,
    filename: `${stem}-edited.${chosen.ext}`,
    mimeType: chosen.mime,
    durationSec: processed.durationSec,
    inputBytes,
    outputBytes: blob.size,
    exportCategory: 'audio',
    warnings,
  };
}
