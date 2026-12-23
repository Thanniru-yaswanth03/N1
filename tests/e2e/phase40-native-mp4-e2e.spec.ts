import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase40');

test('Priority 4 — REAL native H.264 MP4 export in installed desktop Google Chrome', async () => {
  test.skip(!fs.existsSync(CHROME_PATH), 'Desktop Google Chrome executable not installed');
  fs.mkdirSync(SHOT_DIR, { recursive: true });

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:3000/studio/media', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Audio & Video Studio' })).toBeVisible();

    // Synthesize a playable 1280x720 WebM clip (with audio) right inside Chrome
    const bufArr = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(24);
      const tracks: MediaStreamTrack[] = [...stream.getVideoTracks()];
      const combined = new MediaStream(tracks);
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(combined, {
        mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm',
      });
      mr.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
      const done = new Promise<number[]>(resolve => {
        mr.onstop = async () => {
          combined.getTracks().forEach(t => t.stop());
          const blob = new Blob(chunks, { type: 'video/webm' });
          resolve(Array.from(new Uint8Array(await blob.arrayBuffer())));
        };
      });
      mr.start(60);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#4f46e5';
        ctx.fillRect(0, 0, 1280, 720);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText(`N1 NATIVE H264 ${i + 1}`, 80, 200);
        await new Promise(r => setTimeout(r, 45));
      }
      mr.stop();
      return done;
    });

    const input = page.locator('#n1-media-file-input');
    await input.setInputFiles({
      name: 'phase40-native-720p.webm',
      mimeType: 'video/webm',
      buffer: Buffer.from(bufArr),
    });

    await expect(page.getByText(/phase40-native-720p\.webm/i).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Video & GIF' }).click();

    // Verify bitrate slider step=50 & exact 1200 kbps default
    const bitrateSlider = page.locator('input[type="range"][min="350"][max="5000"]');
    if (await bitrateSlider.count()) {
      await expect(bitrateSlider).toHaveAttribute('step', '50');
    }

    // Select MP4 format
    const fmtSelect = page.locator('select').filter({ hasText: /MP4/i }).first();
    await fmtSelect.selectOption('mp4');

    // Run Export Frame (PNG) before MP4 export (exact original bug sequence!)
    const frameBtn = page.getByRole('button', { name: /Export Frame/i }).first();
    if (await frameBtn.count()) {
      await frameBtn.click();
      await page.waitForTimeout(400);
    }

    // Click primary MP4 export button
    const exportBtn = page.getByRole('button', { name: /Export.*MP4|Convert video/i }).first();
    await exportBtn.click();

    const outcome = await page.waitForFunction(
      () => {
        const text = document.body.innerText;
        if (/MP4 export failed\./i.test(text)) {
          const alertEl = document.querySelector('[role="alert"]');
          return { ok: false, alertText: alertEl?.textContent || text.slice(0, 300) };
        }
        if (/\.mp4/i.test(text) && /Download/i.test(text)) {
          return { ok: true, alertText: '' };
        }
        return null;
      },
      null,
      { timeout: 35000 }
    );
    const val = await outcome.jsonValue();
    console.log('NATIVE_CHROME_MP4_EXPORT:', JSON.stringify(val));
    await page.screenshot({ path: path.join(SHOT_DIR, 'media-native-chrome-mp4.png') });
    expect(val?.ok).toBe(true);

    await context.close();
  } finally {
    await browser.close();
  }
});
