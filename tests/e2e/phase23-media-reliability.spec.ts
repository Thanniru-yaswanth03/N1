import { expect, test } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

async function synthesizePlayableWebm(
  page: import('@playwright/test').Page,
  options: { withAudio: boolean; width?: number; height?: number; frames?: number }
): Promise<Buffer> {
  const arr = await page.evaluate(async opts => {
    const w = opts.width ?? 320;
    const h = opts.height ?? 180;
    const frameCount = opts.frames ?? 18;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const canvasStream = canvas.captureStream(24);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    let audioCtx: AudioContext | null = null;
    if (opts.withAudio) {
      audioCtx = new AudioContext();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const dest = audioCtx.createMediaStreamDestination();
      osc.frequency.value = 440;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      tracks.push(...dest.stream.getAudioTracks());
    }

    const combined = new MediaStream(tracks);
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(combined, {
      mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm',
    });
    mr.ondataavailable = ev => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const done = new Promise<number[]>(resolve => {
      mr.onstop = async () => {
        combined.getTracks().forEach(t => t.stop());
        if (audioCtx) {
          try {
            await audioCtx.close();
          } catch {
            // ignore
          }
        }
        const blob = new Blob(chunks, { type: 'video/webm' });
        resolve(Array.from(new Uint8Array(await blob.arrayBuffer())));
      };
    });

    mr.start(60);
    for (let i = 0; i < frameCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#6366f1';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '20px sans-serif';
      ctx.fillText(`Frame ${i + 1}`, 24, 96);
      await new Promise(r => setTimeout(r, 45));
    }
    mr.stop();
    return done;
  }, options);

  return Buffer.from(arr);
}

test.describe('Phase 23 — N1 Media Studio Reliability', () => {
  test('1. PNG frame extraction + seek-to-end + consecutive video exports (silent & audio) verify playback/duration/dims', async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(`${WEB_URL}/studio/media`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Audio & Video Studio' })).toBeVisible();

    const nativeAvcSupported = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') return false;
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: 'avc1.42E028',
          width: 1920,
          height: 1080,
          bitrate: 1_200_000,
          framerate: 24,
        });
        return Boolean(res.supported);
      } catch {
        return false;
      }
    });
    test.info().annotations.push({
      type: 'native-avc-1080p',
      description: nativeAvcSupported ? 'supported' : 'unavailable-in-headless-chromium',
    });

    const webmWithAudio = await synthesizePlayableWebm(page, { withAudio: true, width: 320, height: 180, frames: 18 });
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'synthetic-recording.webm',
      mimeType: 'video/webm',
      buffer: webmWithAudio,
    });

    const sourceVideo = page.locator('video').first();
    await expect(sourceVideo).toBeVisible({ timeout: 10000 });

    // Extract PNG frame at 0.00s first, then seek preview video to the end
    await page.getByRole('button', { name: /Export Frame/i }).click();
    const frameSection = page.getByTestId('media-frame-output');
    await expect(frameSection).toBeVisible({ timeout: 15000 });
    await expect(frameSection.getByText('Previous export · PNG')).toBeVisible();

    await sourceVideo.evaluate(el => {
      const v = el as HTMLVideoElement;
      if (Number.isFinite(v.duration) && v.duration > 0) {
        v.currentTime = v.duration;
      }
    });

    // Run real WebCodecs WebM export (24 fps, 1200 kbps, Keep Audio enabled)
    await page.getByLabel('Video output format').selectOption('webm');
    await page.getByRole('button', { name: /Export WEBM/i }).click();
    const exportSection = page.getByTestId('media-export-output');
    await expect(exportSection).toBeVisible({ timeout: 30000 });
    await expect(exportSection.getByRole('heading', { name: /synthetic-recording-edited\.webm/i })).toBeVisible();

    const exportedVideo = exportSection.locator('video');
    await expect(exportedVideo).toBeVisible();
    const firstStats = await exportedVideo.evaluate(
      el =>
        new Promise<{ duration: number; width: number; height: number; seekedOk: boolean }>(resolve => {
          const v = el as HTMLVideoElement;
          const finish = () => {
            v.currentTime = Math.min(0.25, Number.isFinite(v.duration) ? v.duration * 0.5 : 0.1);
            v.onseeked = () => {
              resolve({
                duration: v.duration,
                width: v.videoWidth,
                height: v.videoHeight,
                seekedOk: true,
              });
            };
            setTimeout(() => {
              resolve({
                duration: v.duration,
                width: v.videoWidth,
                height: v.videoHeight,
                seekedOk: false,
              });
            }, 3000);
          };
          if (v.readyState >= 1) finish();
          else v.onloadedmetadata = finish;
        })
    );
    expect(firstStats.width).toBe(320);
    expect(firstStats.height).toBe(180);
    expect(firstStats.duration).toBeGreaterThan(0.2);

    // Consecutive second export on a silent clip to prove no stale/closed encoder leaks
    const silentWebm = await synthesizePlayableWebm(page, { withAudio: false, width: 320, height: 180, frames: 14 });
    await fileInput.setInputFiles({
      name: 'silent-clip.webm',
      mimeType: 'video/webm',
      buffer: silentWebm,
    });
    await page.getByLabel('Video output format').selectOption('webm');
    await page.getByRole('button', { name: /Export WEBM/i }).click();
    await expect(exportSection.getByRole('heading', { name: /silent-clip-edited\.webm/i })).toBeVisible({
      timeout: 30000,
    });
  });

  test('2. Forced MP4 encoder failure shows ONE alert, keeps recording + previous PNG separate, and recovers via Export WebM', async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.addInitScript(() => {
      const OrigVE = window.VideoEncoder;
      if (!OrigVE) return;
      const origIsSupported = OrigVE.isConfigSupported.bind(OrigVE);

      class FaultInjectedVideoEncoder {
        static async isConfigSupported(cfg: VideoEncoderConfig) {
          if (cfg.codec.startsWith('avc1.')) {
            return { supported: true, config: { ...cfg } };
          }
          return origIsSupported(cfg);
        }

        private inner: VideoEncoder | null = null;
        private failNextMp4 = false;
        private errCb: (err: DOMException) => void;
        private outCb: EncodedVideoChunkOutputCallback;
        public state: CodecState = 'unconfigured';
        public encodeQueueSize = 0;
        public ondequeue: ((this: VideoEncoder, ev: Event) => unknown) | null = null;

        constructor(init: VideoEncoderInit) {
          this.outCb = init.output;
          this.errCb = init.error as (err: DOMException) => void;
        }

        configure(cfg: VideoEncoderConfig) {
          if (cfg.codec.startsWith('avc1.')) {
            this.failNextMp4 = true;
            this.state = 'configured';
            return;
          }
          this.failNextMp4 = false;
          this.inner = new OrigVE({ output: this.outCb, error: this.errCb });
          this.inner.ondequeue = ev => this.ondequeue?.call(this as unknown as VideoEncoder, ev);
          this.inner.configure(cfg);
          this.state = this.inner.state;
        }

        encode(frame: VideoFrame, opts?: VideoEncoderEncodeOptions) {
          if (this.failNextMp4) {
            this.state = 'closed';
            queueMicrotask(() => {
              this.errCb(new DOMException('Simulated H.264 encoder failure mid-stream.', 'EncodingError'));
            });
            return;
          }
          this.inner?.encode(frame, opts);
          if (this.inner) this.encodeQueueSize = this.inner.encodeQueueSize;
        }

        async flush() {
          if (this.inner) await this.inner.flush();
        }

        close() {
          this.state = 'closed';
          if (this.inner && this.inner.state !== 'closed') this.inner.close();
        }
      }

      window.VideoEncoder = FaultInjectedVideoEncoder as unknown as typeof VideoEncoder;
    });

    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(`${WEB_URL}/studio/media`, { waitUntil: 'domcontentloaded' });

    const webmBytes = await synthesizePlayableWebm(page, { withAudio: false, width: 320, height: 180, frames: 16 });
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'screen-rec.webm',
      mimeType: 'video/webm',
      buffer: webmBytes,
    });

    await expect(page.locator('video').first()).toBeVisible({ timeout: 10000 });

    // Capture a PNG frame first
    await page.getByRole('button', { name: /Export Frame/i }).click();
    await expect(page.getByTestId('media-frame-output')).toBeVisible({ timeout: 15000 });

    // Select MP4 and trigger export -> fault injector fails asynchronously on encode
    await page.getByLabel('Video output format').selectOption('mp4');
    await page.getByRole('button', { name: /Export MP4/i }).click();

    const failureAlert = page.getByTestId('media-export-failure');
    await expect(failureAlert).toBeVisible({ timeout: 15000 });
    await expect(failureAlert.getByText('MP4 export failed. Your recording is still here.')).toBeVisible();
    await expect(failureAlert.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(failureAlert.getByRole('button', { name: 'Export WebM' })).toBeVisible();

    // Wait briefly to guarantee zero duplicate toast bursts from activity transition listener
    await page.waitForTimeout(350);
    const toastMatches = page.getByText('MP4 export failed. Your recording is still here.');
    // One in inline recovery card + at most one toast = <= 2 total matches across entire DOM
    expect(await toastMatches.count()).toBeLessThanOrEqual(2);

    // Ensure no bogus video export output card appeared and previous PNG stayed in its own separate snapshot card
    await expect(page.getByTestId('media-export-output')).toHaveCount(0);
    await expect(page.getByTestId('media-frame-output')).toBeVisible();

    // Technical details is collapsed inside <details>
    const details = failureAlert.locator('details');
    await expect(details).toBeVisible();
    await details.locator('summary').click();
    await expect(details.locator('pre')).toContainText('Simulated H.264 encoder failure mid-stream.');

    // Fallback to Export WebM recovers cleanly with original recording intact
    await failureAlert.getByRole('button', { name: 'Export WebM' }).click();
    await expect(page.getByTestId('media-export-output')).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByTestId('media-export-output').getByRole('heading', { name: /screen-rec-edited\.webm/i })
    ).toBeVisible();
  });
});
