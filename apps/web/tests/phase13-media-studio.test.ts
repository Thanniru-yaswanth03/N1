import { describe, expect, it } from 'vitest';
import { TOOL_REGISTRY } from '../src/lib/tools/registry';
import { processingEngine } from '../src/lib/processing/engine';
import {
  applyGainNormalizeAndFadesToSamples,
  computeWaveformPeaks,
  encodeMp3FromFloat32,
  encodeWavPcm16,
  inspectMediaSignature,
} from '../src/lib/media-studio/audio-engine';
import { computeVideoExportDimensions } from '../src/lib/media-studio/video-engine';
import {
  parseSubtitles,
  serializeSrt,
  serializeVtt,
  validateSubtitleCues,
} from '../src/lib/media-studio/subtitles';
import { ensureMediaOperationsRegistered } from '../src/lib/media-studio/operations';

describe('Phase 13 — Audio & Video Studio Engines, Codecs, Subtitles & Benchmarks', () => {
  it('identifies authentic audio, video, and subtitle signatures cleanly', () => {
    const wav = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 65, 86, 69]);
    expect(inspectMediaSignature(wav, 'clip.wav', 'audio/wav')).toEqual({
      containerSignature: 'RIFF/WAVE',
      mediaKind: 'audio',
    });

    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(inspectMediaSignature(webm, 'clip.webm', 'video/webm').mediaKind).toBe('video');

    const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
    expect(inspectMediaSignature(mp4, 'clip.mp4', 'video/mp4').mediaKind).toBe('video');

    expect(inspectMediaSignature(new Uint8Array(), 'track.vtt', 'text/vtt').mediaKind).toBe(
      'subtitle'
    );
  });

  it('trims, peak-normalizes, fades, computes peaks, and encodes verified WAV + MP3 outputs', async () => {
    const sampleRate = 44100;
    const totalSamples = sampleRate * 2; // 2.0s benchmark tone
    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      const val = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
      left[i] = val;
      right[i] = val * 0.8;
    }

    const peaks = computeWaveformPeaks(left, 64);
    expect(peaks).toHaveLength(64);
    expect(Math.max(...peaks)).toBeCloseTo(0.25, 2);

    const processed = applyGainNormalizeAndFadesToSamples([left, right], sampleRate, {
      trimStartSec: 0.25,
      trimEndSec: 1.75,
      volumeMultiplier: 1,
      normalizePeak: true,
      fadeInSec: 0.1,
      fadeOutSec: 0.1,
      channels: 2,
    });
    expect(processed.durationSec).toBeCloseTo(1.5, 2);
    // Fade-in starts silently cleanly at index 0
    expect(Math.abs(processed.channels[0]![0]!)).toBe(0);

    const wavBytes = encodeWavPcm16(processed.channels, sampleRate);
    expect(String.fromCharCode(...wavBytes.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wavBytes.subarray(8, 12))).toBe('WAVE');
    expect(wavBytes.byteLength).toBe(44 + processed.channels[0]!.length * 2 * 2);

    const t0 = performance.now();
    const mp3Bytes = await encodeMp3FromFloat32(processed.channels, sampleRate, 128);
    const mp3Ms = performance.now() - t0;
    expect(mp3Bytes.byteLength).toBeGreaterThan(8000);
    // MPEG-1 Layer III frame sync (0xFF 0xFB / 0xFA / etc.)
    expect(mp3Bytes[0]).toBe(0xff);
    expect((mp3Bytes[1]! & 0xe0) === 0xe0).toBe(true);
    expect(mp3Ms).toBeLessThan(15_000);
  });

  it('computes even rotated video dimensions cleanly and encodes GIF89a binaries via gifenc', async () => {
    expect(computeVideoExportDimensions(1921, 1081, 1280, 90)).toEqual({
      width: 1080,
      height: 1920,
    });

    const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
    const gif = GIFEncoder();
    const rgba = new Uint8Array(16 * 16 * 4);
    rgba.fill(255);
    const palette = quantize(rgba, 16);
    const idx = applyPalette(rgba, palette);
    gif.writeFrame(idx, 16, 16, { palette, delay: 100 });
    gif.finish();
    const bytes = gif.bytes();
    expect(String.fromCharCode(...bytes.subarray(0, 6))).toBe('GIF89a');
  });

  it('parses, validates overlaps, and converts SRT <-> WebVTT subtitles accurately', () => {
    const srt = `1\n00:00:01,000 --> 00:00:03,250\nLine one\n\n2\n00:00:02,500 --> 00:00:05,000\nOverlap line\n`;
    const parsed = parseSubtitles(srt);
    expect(parsed.format).toBe('srt');
    expect(parsed.cues).toHaveLength(2);

    const issues = validateSubtitleCues(parsed.cues);
    expect(issues.some(i => i.includes('starts before previous cue'))).toBe(true);

    const vtt = serializeVtt(parsed.cues);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:01.000 --> 00:00:03.250');

    const roundTripSrt = serializeSrt(parseSubtitles(vtt).cues);
    expect(roundTripSrt).toContain('00:00:01,000 --> 00:00:03,250');
  });

  it('registers Media Studio adapters cleanly without modifying 32 core registry tools', () => {
    expect(TOOL_REGISTRY).toHaveLength(32);
    ensureMediaOperationsRegistered();
    expect(processingEngine.hasAdapter('studio.media.process-audio')).toBe(true);
    expect(processingEngine.hasAdapter('studio.media.process-video')).toBe(true);
    expect(processingEngine.hasAdapter('studio.media.extract-audio')).toBe(true);
    expect(processingEngine.hasAdapter('studio.media.extract-frame')).toBe(true);
  });
});
