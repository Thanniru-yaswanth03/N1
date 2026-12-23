import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

test('Priority 4 — Probe native H.264 WebCodecs support in installed desktop Chrome', async () => {
  test.skip(!fs.existsSync(CHROME_PATH), 'Desktop Google Chrome executable not installed');

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
  });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('http://localhost:3000/studio/media', { waitUntil: 'domcontentloaded' });

    const support = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') {
        return { hasVideoEncoder: false };
      }
      const videoChecks: Array<{ codec: string; width: number; height: number; supported: boolean }> = [];
      for (const codec of ['avc1.42E028', 'avc1.4D0028', 'avc1.640028', 'avc1.42001f']) {
        for (const [width, height] of [
          [1920, 1080],
          [1280, 720],
        ]) {
          try {
            const res = await VideoEncoder.isConfigSupported({
              codec,
              width: width!,
              height: height!,
              bitrate: 1_200_000,
              framerate: 24,
            });
            videoChecks.push({ codec, width: width!, height: height!, supported: Boolean(res.supported) });
          } catch {
            videoChecks.push({ codec, width: width!, height: height!, supported: false });
          }
        }
      }
      let aacSupported = false;
      if (typeof AudioEncoder !== 'undefined') {
        try {
          const a = await AudioEncoder.isConfigSupported({
            codec: 'mp4a.40.2',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128_000,
          });
          aacSupported = Boolean(a.supported);
        } catch {
          aacSupported = false;
        }
      }
      return { hasVideoEncoder: true, videoChecks, aacSupported };
    });

    console.log('NATIVE_CHROME_WEBCODECS_PROBE:', JSON.stringify(support, null, 2));
    expect(support.hasVideoEncoder).toBe(true);
    await context.close();
  } finally {
    await browser.close();
  }
});
