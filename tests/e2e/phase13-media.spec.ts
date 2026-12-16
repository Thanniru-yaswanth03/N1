import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

function buildSineWavBuffer(durationSec = 1.4, sampleRate = 22050): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000);
    buf.writeInt16LE(s, 44 + i * 2);
  }
  return buf;
}

test.describe('N1 2.0 Phase 13: Audio & Video Studio E2E Verification', () => {
  test('1. Processes WAV->MP3 trim/normalize, generates real WebM->GIF & frame extraction, converts SRT/VTT without uploads', async ({
    page,
  }) => {
    test.setTimeout(90000);
    const externalUploads: string[] = [];
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', req => {
      const url = req.url();
      if (
        !url.startsWith(WEB_URL) &&
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:')
      ) {
        externalUploads.push(`${req.method()} ${url}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/studio/media`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Audio & Video Studio' })).toBeVisible();

    // 1. Audio Studio: import genuine WAV, trim + peak normalize + convert to MP3
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'tone-sample.wav',
      mimeType: 'audio/wav',
      buffer: buildSineWavBuffer(1.4),
    });

    await expect(page.locator('canvas')).toBeVisible();
    await page.getByLabel('Audio trim end seconds').fill('1.0');
    await page.getByLabel('Audio output format').selectOption('mp3');
    await page.getByRole('button', { name: /Process & Export Audio/i }).click();

    await expect(page.getByRole('heading', { name: 'tone-sample-edited.mp3' })).toBeVisible({
      timeout: 20000,
    });
    const [mp3Dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download Output' }).click(),
    ]);
    const mp3Path = await mp3Dl.path();
    const mp3Bytes = fs.readFileSync(mp3Path!);
    expect(mp3Bytes[0]).toBe(0xff);

    // 2. Synthesize genuine short playable WebM inside Chromium via Canvas + MediaRecorder and test Video->GIF + Frame export
    const webmArr = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 140;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(12);
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm',
      });
      mr.ondataavailable = e => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<number[]>(resolve => {
        mr.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          const b = new Blob(chunks, { type: 'video/webm' });
          resolve(Array.from(new Uint8Array(await b.arrayBuffer())));
        };
      });
      mr.start(100);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1e293b' : '#4f46e5';
        ctx.fillRect(0, 0, 240, 140);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(`N1 FRAME ${i + 1}`, 24, 80);
        await new Promise(r => setTimeout(r, 90));
      }
      mr.stop();
      return done;
    });

    await fileInput.setInputFiles({
      name: 'demo-clip.webm',
      mimeType: 'video/webm',
      buffer: Buffer.from(webmArr),
    });

    await expect(page.getByLabel('Video output format')).toBeVisible({ timeout: 10000 });
    // Test compressed WebM transcoding + rotation cleanly via WebCodecs
    await page.getByLabel('Video output format').selectOption('webm');
    await page.getByLabel('Video trim end seconds').fill('0.5');
    await page.getByRole('button', { name: /Export WEBM/i }).click();
    await expect(page.getByRole('heading', { name: 'demo-clip-edited.webm' })).toBeVisible({
      timeout: 25000,
    });

    // Test GIF export
    await page.getByLabel('Video output format').selectOption('gif');
    await page.getByRole('button', { name: /Export GIF/i }).click();
    await expect(page.getByRole('heading', { name: 'demo-clip-clip.gif' })).toBeVisible({
      timeout: 25000,
    });

    const [gifDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download Output' }).click(),
    ]);
    const gifPath = await gifDl.path();
    const gifBytes = fs.readFileSync(gifPath!);
    expect(gifBytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');

    fs.mkdirSync('docs/screenshots/n1-v2-phase13', { recursive: true });
    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase13/media-desktop.png', fullPage: false });

    // Frame PNG capture
    await page.getByRole('button', { name: /Export Frame/i }).click();
    await expect(page.getByRole('heading', { name: /demo-clip-frame-/i })).toBeVisible({
      timeout: 15000,
    });

    // 3. Subtitles SRT <-> VTT export
    await page.getByRole('button', { name: /Subtitles \(SRT \/ VTT\)/i }).click();
    const [vttDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export .VTT' }).click(),
    ]);
    const vttContent = fs.readFileSync((await vttDl.path())!, 'utf8');
    expect(vttContent.startsWith('WEBVTT')).toBe(true);

    expect(externalUploads).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Handles malformed files cleanly, verifies mobile 390x844 controls sheet & zero overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/studio/media`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Audio & Video Studio' })).toBeVisible();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'corrupt.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.from('not-media'),
    });
    await expect(page.getByText(/Audio decode error/i)).toBeVisible();

    await fileInput.setInputFiles({
      name: 'bad.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('garbage'),
    });
    await expect(page.getByText(/Unsupported media file/i)).toBeVisible();

    await page.getByRole('button', { name: 'Settings & Export' }).click();
    await expect(page.getByRole('dialog', { name: 'Media Studio Settings and Export' })).toBeVisible();
    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase13/media-mobile.png', fullPage: false });
    await page.getByRole('button', { name: 'Done' }).click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
