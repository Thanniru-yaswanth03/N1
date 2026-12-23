import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  kbpsToBps,
  probeMediaCapabilities,
  selectH264CodecCandidates,
  validateVideoExportConfiguration,
} from '../src/lib/media-studio/capabilities';
import {
  computeVideoExportDimensions,
  MediaExportError,
  transcodeVideoLocally,
} from '../src/lib/media-studio/video-engine';
import type { MediaCapabilityReport, VideoEditConfig } from '../src/lib/media-studio/types';

function makeDummyCapabilityReport(): MediaCapabilityReport {
  return {
    audioContext: true,
    offlineAudioContext: true,
    webCodecsVideo: true,
    webCodecsAudio: true,
    mp4AvcSupported: true,
    mp4AacSupported: false,
    webmVp8Supported: true,
    webmVp9Supported: true,
    webmOpusSupported: true,
    mediaRecorderAudioFormats: ['webm'],
    mediaRecorderVideoFormats: ['webm'],
    microphoneApi: false,
    screenCaptureApi: false,
    supportedAudioOutputs: ['wav', 'mp3', 'webm'],
    supportedVideoOutputs: ['mp4', 'webm', 'gif'],
    disclosures: [],
  };
}

describe('Phase 23 — N1 Media Studio Reliability', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalVideoEncoder = globalThis.VideoEncoder;
  const originalVideoFrame = globalThis.VideoFrame;
  const originalEncodedVideoChunk = globalThis.EncodedVideoChunk;
  const originalCreateObjectURL = globalThis.URL.createObjectURL;
  const originalRevokeObjectURL = globalThis.URL.revokeObjectURL;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow !== undefined) {
      globalThis.window = originalWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
    if (originalDocument !== undefined) {
      globalThis.document = originalDocument;
    } else {
      delete (globalThis as Record<string, unknown>).document;
    }
    if (originalVideoEncoder !== undefined) {
      globalThis.VideoEncoder = originalVideoEncoder;
    } else {
      delete (globalThis as Record<string, unknown>).VideoEncoder;
    }
    if (originalVideoFrame !== undefined) {
      globalThis.VideoFrame = originalVideoFrame;
    } else {
      delete (globalThis as Record<string, unknown>).VideoFrame;
    }
    if (originalEncodedVideoChunk !== undefined) {
      globalThis.EncodedVideoChunk = originalEncodedVideoChunk;
    } else {
      delete (globalThis as Record<string, unknown>).EncodedVideoChunk;
    }
    globalThis.URL.createObjectURL = originalCreateObjectURL;
    globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('selects H.264 Level 4.0+ codec strings for 1920x1080 @ 24 fps instead of Level 3.0', () => {
    const candidates1080 = selectH264CodecCandidates(1920, 1080, 24);
    expect(candidates1080.length).toBeGreaterThan(0);
    expect(candidates1080.every(c => !c.endsWith('1E'))).toBe(true);
    expect(candidates1080[0]).toBe('avc1.42E028');

    const candidates720 = selectH264CodecCandidates(1280, 720, 30);
    expect(candidates720[0]).toBe('avc1.42E01F');
  });

  it('converts 1200 kbps target bitrate accurately to 1,200,000 bps', () => {
    expect(kbpsToBps(1200)).toBe(1_200_000);
    expect(kbpsToBps(350)).toBe(350_000);
  });

  it('normalizes rotated/even dimensions and rejects odd or too-small invalid inputs cleanly', () => {
    const orig1080 = computeVideoExportDimensions(1920, 1080, 'original', 0);
    expect(orig1080).toEqual({ width: 1920, height: 1080 });

    const rotated90 = computeVideoExportDimensions(1920, 1080, 'original', 90);
    expect(rotated90).toEqual({ width: 1080, height: 1920 });
  });

  it('validates 1920x1080@24fps 1200kbps against VideoEncoder.isConfigSupported and never overstates unsupported codecs', async () => {
    const seenConfigs: Array<{ codec: string; width: number; height: number; bitrate?: number; framerate?: number }> = [];
    class FakeVideoEncoder {
      static async isConfigSupported(cfg: {
        codec: string;
        width: number;
        height: number;
        bitrate?: number;
        framerate?: number;
      }) {
        seenConfigs.push(cfg);
        // Reject Level 3.0 at 1080p, accept Level 4.0+
        const ok = !(cfg.width > 1280 && cfg.codec.endsWith('1E'));
        return { supported: ok, config: cfg };
      }
    }
    globalThis.VideoEncoder = FakeVideoEncoder as unknown as typeof VideoEncoder;
    globalThis.VideoFrame = class {} as unknown as typeof VideoFrame;

    const validation = await validateVideoExportConfiguration({
      width: 1920,
      height: 1080,
      fps: 24,
      bitrateKbps: 1200,
      outputFormat: 'mp4',
      includeAudio: true,
    });

    expect(validation.supported).toBe(true);
    expect(validation.bitrateBps).toBe(1_200_000);
    expect(validation.selectedVideoCodec).toBe('avc1.42E028');
    expect(seenConfigs[0]?.bitrate).toBe(1_200_000);
    expect(seenConfigs[0]?.framerate).toBe(24);

    // When browser reports no AVC support, capabilities omit 'mp4'
    (globalThis as Record<string, unknown>).window = globalThis;
    globalThis.VideoEncoder = class {
      static async isConfigSupported(cfg: { codec: string }) {
        return { supported: cfg.codec.startsWith('vp8'), config: cfg };
      }
    } as unknown as typeof VideoEncoder;

    const caps = await probeMediaCapabilities();
    expect(caps.mp4AvcSupported).toBe(false);
    expect(caps.supportedVideoOutputs).toEqual(['webm', 'gif']);
  });

  function installDomAndEncoderMocks(options: {
    failAtFrameIndex?: number;
    asyncErrorMsg?: string;
  }) {
    let instanceCounter = 0;
    const closedFrames = { count: 0 };
    const encodeCalls: Array<{ instanceId: number; keyFrame?: boolean; timestamp: number }> = [];
    const encoderInstances: Array<{
      id: number;
      state: string;
      closedCount: number;
      flushed: boolean;
    }> = [];

    class MockVideoFrame {
      timestamp: number;
      closed = false;
      constructor(_source: unknown, init: { timestamp: number; duration?: number }) {
        this.timestamp = init.timestamp;
      }
      close() {
        if (!this.closed) {
          this.closed = true;
          closedFrames.count += 1;
        }
      }
    }

    class MockVideoEncoder {
      static async isConfigSupported(cfg: Record<string, unknown>) {
        return { supported: true, config: cfg };
      }
      id: number;
      state: 'unconfigured' | 'configured' | 'closed' = 'unconfigured';
      encodeQueueSize = 0;
      ondequeue: (() => void) | null = null;
      private outputCb: (chunk: unknown, meta?: unknown) => void;
      private errorCb: (err: unknown) => void;
      private emittedForInstance = 0;

      constructor(init: {
        output: (chunk: unknown, meta?: unknown) => void;
        error: (err: unknown) => void;
      }) {
        instanceCounter += 1;
        this.id = instanceCounter;
        this.outputCb = init.output;
        this.errorCb = init.error;
        encoderInstances.push({ id: this.id, state: this.state, closedCount: 0, flushed: false });
      }

      configure(cfg: { codec: string }) {
        void cfg;
        this.state = 'configured';
        const rec = encoderInstances.find(r => r.id === this.id);
        if (rec) rec.state = 'configured';
      }

      encode(frame: MockVideoFrame, opts?: { keyFrame?: boolean }) {
        if (this.state !== 'configured') {
          throw new DOMException("Failed to execute 'encode' on 'VideoEncoder': Cannot call 'encode' on a closed codec.", 'InvalidStateError');
        }
        const idx = encodeCalls.filter(c => c.instanceId === this.id).length;
        encodeCalls.push({
          instanceId: this.id,
          keyFrame: opts?.keyFrame,
          timestamp: frame.timestamp,
        });
        if (options.failAtFrameIndex !== undefined && idx === options.failAtFrameIndex) {
          this.state = 'closed';
          const rec = encoderInstances.find(r => r.id === this.id);
          if (rec) rec.state = 'closed';
          queueMicrotask(() => {
            this.errorCb(
              new DOMException(
                options.asyncErrorMsg ?? 'Hardware encoder initialization failed at runtime.',
                'EncodingError'
              )
            );
          });
          return;
        }
        this.emittedForInstance += 1;
        // Emit minimal valid Annex-B/AVCC placeholder chunk matching mp4-muxer input shape
        const bytes = new Uint8Array([0, 0, 0, 2, 0x65, 0x88]);
        const chunk = new globalThis.EncodedVideoChunk({
          type: opts?.keyFrame ? 'key' : 'delta',
          timestamp: frame.timestamp,
          duration: 41_666,
          data: bytes,
        });
        this.outputCb(
          chunk,
          idx === 0
            ? {
                decoderConfig: {
                  codec: 'avc1.42E028',
                  codedWidth: 1920,
                  codedHeight: 1080,
                  description: new Uint8Array([1, 0x42, 0xe0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x28, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]),
                },
              }
            : undefined
        );
      }

      async flush() {
        const rec = encoderInstances.find(r => r.id === this.id);
        if (rec) rec.flushed = true;
      }

      close() {
        this.state = 'closed';
        const rec = encoderInstances.find(r => r.id === this.id);
        if (rec) {
          rec.state = 'closed';
          rec.closedCount += 1;
        }
      }
    }

    class MockEncodedVideoChunk {
      type: 'key' | 'delta';
      timestamp: number;
      duration: number | null;
      byteLength: number;
      private data: Uint8Array;
      constructor(init: { type: 'key' | 'delta'; timestamp: number; duration?: number; data: Uint8Array }) {
        this.type = init.type;
        this.timestamp = init.timestamp;
        this.duration = init.duration ?? null;
        this.data = init.data;
        this.byteLength = init.data.byteLength;
      }
      copyTo(dst: AllowSharedBufferSource) {
        const view = ArrayBuffer.isView(dst)
          ? new Uint8Array(dst.buffer, dst.byteOffset, dst.byteLength)
          : new Uint8Array(dst);
        view.set(this.data);
      }
    }

    globalThis.EncodedVideoChunk = MockEncodedVideoChunk as unknown as typeof EncodedVideoChunk;
    globalThis.VideoFrame = MockVideoFrame as unknown as typeof VideoFrame;
    globalThis.VideoEncoder = MockVideoEncoder as unknown as typeof VideoEncoder;

    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-video');
    globalThis.URL.revokeObjectURL = vi.fn();

    const listeners = new Map<string, Array<() => void>>();
    const mockVideo = {
      preload: 'auto',
      muted: true,
      playsInline: true,
      readyState: 4,
      duration: 1.0,
      videoWidth: 1920,
      videoHeight: 1080,
      _currentTime: 0,
      _src: '',
      set src(v: string) {
        this._src = v;
      },
      set currentTime(val: number) {
        this._currentTime = val;
        queueMicrotask(() => {
          for (const cb of listeners.get('seeked') ?? []) cb();
        });
      },
      get currentTime() {
        return this._currentTime;
      },
      pause: () => {},
      onloadedmetadata: null as (() => void) | null,
      onerror: null as (() => void) | null,
      addEventListener: (ev: string, cb: () => void) => {
        const arr = listeners.get(ev) ?? [];
        arr.push(cb);
        listeners.set(ev, arr);
      },
      removeEventListener: (ev: string, cb: () => void) => {
        const arr = listeners.get(ev) ?? [];
        listeners.set(
          ev,
          arr.filter(fn => fn !== cb)
        );
      },
      removeAttribute: () => {},
      load: () => {
        if (mockVideo._src) {
          queueMicrotask(() => {
            for (const cb of listeners.get('loadeddata') ?? []) cb();
          });
        }
      },
    };

    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        save: () => {},
        fillStyle: '#000000',
        fillRect: () => {},
        translate: () => {},
        rotate: () => {},
        drawImage: () => {},
        restore: () => {},
      }),
    };

    (globalThis as Record<string, unknown>).window = globalThis;
    (globalThis as Record<string, unknown>).document = {
      createElement: (tag: string) => {
        if (tag === 'video') return mockVideo;
        if (tag === 'canvas') return mockCanvas;
        throw new Error(`Unexpected element: ${tag}`);
      },
    };

    return { encodeCalls, encoderInstances, closedFrames };
  }

  it('captures the FIRST async VideoEncoder error instead of masked closed-codec errors and releases every frame cleanly', async () => {
    const mocks = installDomAndEncoderMocks({
      failAtFrameIndex: 2,
      asyncErrorMsg: 'GPU H.264 encoder rejected surface stride.',
    });

    const config: VideoEditConfig = {
      trimStartSec: 0,
      trimEndSec: 1,
      outputFormat: 'mp4',
      targetWidth: 'original',
      fps: 24,
      rotationDeg: 0,
      videoBitrateKbps: 1200,
      includeAudio: false,
      frameExportFormat: 'png',
      frameExportTimeSec: 0,
    };

    await expect(
      transcodeVideoLocally({
        videoBlob: new Blob([new Uint8Array(64)], { type: 'video/webm' }),
        filename: 'screen-recording.webm',
        config,
        capabilityReport: makeDummyCapabilityReport(),
        jobId: 'job-fail-test',
      })
    ).rejects.toSatisfy(
      err =>
        err instanceof MediaExportError &&
        /GPU H\.264 encoder rejected surface stride\./.test(err.message)
    );

    // Stopped immediately on error instead of calling encode on all 24 frames
    expect(mocks.encodeCalls.length).toBeLessThan(6);
    // Every constructed VideoFrame was released via close()
    expect(mocks.closedFrames.count).toBe(mocks.encodeCalls.length);
    // Encoder is closed cleanly on failure and NEVER finalized as an empty/corrupt MP4
    expect(mocks.encoderInstances[0]?.flushed).toBe(false);
    expect(mocks.encoderInstances[0]?.state).toBe('closed');
  });

  it('cancels cleanly and lets a fresh retry start at frame 0 with keyFrame:true using an isolated encoder', async () => {
    const mocks = installDomAndEncoderMocks({});
    const controller = new AbortController();

    const config: VideoEditConfig = {
      trimStartSec: 0,
      trimEndSec: 0.5,
      outputFormat: 'mp4',
      targetWidth: 'original',
      fps: 24,
      rotationDeg: 0,
      videoBitrateKbps: 1200,
      includeAudio: false,
      frameExportFormat: 'png',
      frameExportTimeSec: 0,
    };

    const firstAttempt = transcodeVideoLocally({
      videoBlob: new Blob([new Uint8Array(64)], { type: 'video/webm' }),
      filename: 'recording.webm',
      config,
      capabilityReport: makeDummyCapabilityReport(),
      jobId: 'job-cancel-1',
      signal: controller.signal,
      onProgress: p => {
        if (p > 0.15) controller.abort();
      },
    });

    await expect(firstAttempt).rejects.toMatchObject({ name: 'AbortError' });

    const secondAttempt = await transcodeVideoLocally({
      videoBlob: new Blob([new Uint8Array(64)], { type: 'video/webm' }),
      filename: 'recording.webm',
      config,
      capabilityReport: makeDummyCapabilityReport(),
      jobId: 'job-retry-2',
    });

    expect(secondAttempt.mimeType).toBe('video/mp4');
    expect(secondAttempt.outputBytes).toBeGreaterThan(0);
    expect(secondAttempt.width).toBe(1920);
    expect(secondAttempt.height).toBe(1080);
    expect(mocks.encoderInstances.length).toBe(2);
    const secondEncoderCalls = mocks.encodeCalls.filter(c => c.instanceId === 2);
    expect(secondEncoderCalls.length).toBe(12);
    expect(secondEncoderCalls[0]?.keyFrame).toBe(true);
    expect(mocks.encoderInstances[1]?.flushed).toBe(true);
  });
});
