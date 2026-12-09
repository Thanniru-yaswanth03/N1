import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { unzipSync } from 'fflate';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const HEIC_FIXTURE = path.join(FIXTURES_DIR, 'IMG_1001.HEIC');
const AAE_FIXTURE = path.join(FIXTURES_DIR, 'IMG_1001.AAE');

test.describe('N1 Universal Batch Image Converter — Full Real Browser E2E Suite', () => {
  test('1. Converts real IMG_1001.HEIC + matched IMG_1001.AAE to JPG, validates output bytes, ZIP & Before/After modal with ZERO network uploads', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const externalNetworkCalls: string[] = [];

    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost') && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalNetworkCalls.push(url);
      }
      if (url.includes('/api/')) {
        externalNetworkCalls.push(`UNEXPECTED_API_CALL:${url}`);
      }
    });

    await page.goto('/tools/image-converter');
    await expect(page.locator('h1', { hasText: 'Image Converter' })).toBeVisible();

    // Wait for capability strip to finish probing
    await expect(page.locator('text=Detected Codecs:')).toBeVisible();

    // Upload real HEIC + matching AAE fixture via native file input
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles([HEIC_FIXTURE, AAE_FIXTURE]);

    // Verify AAE matched automatically and HEIC shows Has AAE badge
    await expect(page.locator('text=IMG_1001.HEIC')).toBeVisible();
    await expect(page.locator('text=IMG_1001.AAE')).toBeVisible();
    await expect(page.locator('text=AAE · Matched')).toBeVisible();
    await expect(page.locator('text=Has AAE')).toBeVisible();

    // Verify Usage Guide opens and closes cleanly
    await page.locator('button', { hasText: 'Usage & Apple AAE Guide' }).click();
    await expect(page.locator('text=Zero-Server Privacy Guarantee')).toBeVisible();
    await page.locator('div[role="dialog"] button', { hasText: 'Got it' }).click();
    await expect(page.locator('text=Zero-Server Privacy Guarantee')).not.toBeVisible();

    // Convert single HEIC -> JPG
    const convertBtn = page.locator('button', { hasText: /Convert 1 Image/i }).first();
    await expect(convertBtn).toBeVisible();
    await convertBtn.click();

    // Wait for Summary Modal confirming 1 converted, 0 failed
    const summaryDialog = page.locator('div[role="dialog"]', { hasText: 'Batch Conversion Summary' });
    await expect(summaryDialog).toBeVisible({ timeout: 25000 });
    await expect(summaryDialog.locator('text=Converted Successfully')).toBeVisible();
    await expect(summaryDialog.locator('text=Matched AAE Sidecars')).toBeVisible();
    await summaryDialog.locator('button', { hasText: 'Done' }).click();

    // Verify row status = Done
    await expect(page.locator('text=Done').first()).toBeVisible();

    // Open Before/After Compare Modal and confirm both images load cleanly
    await page.locator('button', { hasText: 'Compare' }).first().click();
    const compareDialog = page.locator('div[role="dialog"]', { hasText: 'Compare: IMG_1001.HEIC' });
    await expect(compareDialog).toBeVisible();
    await expect(compareDialog.locator('img[alt="Converted output preview"]')).toBeVisible({ timeout: 15000 });
    await expect(compareDialog.locator('img[alt="Original input preview"]')).toBeVisible({ timeout: 15000 });
    await compareDialog.locator('button[aria-label="Close dialog"]').click();

    // Test Individual File Download and verify real JPEG bytes
    const [singleDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download', exact: true }).first().click(),
    ]);
    const singlePath = testInfo.outputPath('single-out.jpg');
    await singleDownload.saveAs(singlePath);
    const jpgBytes = fs.readFileSync(singlePath);
    expect(jpgBytes[0]).toBe(0xff);
    expect(jpgBytes[1]).toBe(0xd8);
    expect(jpgBytes[2]).toBe(0xff);

    // Test Streaming ZIP Download and verify archive integrity via unzipSync
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('button', { hasText: 'Download All ZIP' }).first().click(),
    ]);
    const zipPath = testInfo.outputPath('out-archive.zip');
    await zipDownload.saveAs(zipPath);
    const zipBytes = new Uint8Array(fs.readFileSync(zipPath));
    const entries = unzipSync(zipBytes);
    expect(entries['IMG_1001.jpg']).toBeDefined();
    expect(entries['IMG_1001.jpg']![0]).toBe(0xff);
    expect(entries['IMG_1001.jpg']![1]).toBe(0xd8);
    expect(entries['conversion-report.json']).toBeDefined();
    const reportJson = JSON.parse(Buffer.from(entries['conversion-report.json']!).toString('utf-8'));
    expect(reportJson.successfullyConverted).toBe(1);
    expect(reportJson.matchedAaeFiles).toBe(1);

    expect(externalNetworkCalls).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Handles mixed formats, transparent PNG->JPG white matte, spoofed extensions, AAE unmatched/ambiguous manual link, and malformed security rejections', async ({
    page,
  }, testInfo) => {
    await page.goto('/tools/image-converter');
    await expect(page.locator('text=Detected Codecs:')).toBeVisible();

    // Create real transparent PNG, real TIFF, spoofed JPEG named fake.png, malicious shell script, unmatched AAE in browser
    await page.evaluate(async () => {
      const mkPngBlob = async (): Promise<Uint8Array> => {
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext('2d')!;
        // Top-left transparent, bottom-right solid purple
        ctx.clearRect(0, 0, 16, 16);
        ctx.fillStyle = '#7c3aed';
        ctx.fillRect(8, 8, 8, 8);
        const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'));
        return new Uint8Array(await blob.arrayBuffer());
      };

      const mkJpgBlob = async (fill: string): Promise<Uint8Array> => {
        const c = document.createElement('canvas');
        c.width = 12;
        c.height = 12;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, 12, 12);
        const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/jpeg', 0.9));
        return new Uint8Array(await blob.arrayBuffer());
      };

      const pngBytes = await mkPngBlob();
      const disguisedJpgBytes = await mkJpgBlob('#10b981');
      const uniqueOrigJpgBytes = await mkJpgBlob('#ef4444');
      const badScript = new TextEncoder().encode('#!/bin/sh\necho pwn\n');
      const missingAae = new TextEncoder().encode(
        '<?xml version="1.0"?><plist version="1.0"><dict><key>adjustmentFormatIdentifier</key><string>com.apple.photo</string></dict></plist>'
      );

      const files = [
        new File([pngBytes.buffer as ArrayBuffer], 'transparent.png', { type: 'image/png' }),
        new File([disguisedJpgBytes.buffer as ArrayBuffer], 'disguised.png', { type: 'image/png' }),
        new File([uniqueOrigJpgBytes.buffer as ArrayBuffer], 'IMG_2020.JPG', { type: 'image/jpeg' }),
        new File([badScript.buffer as ArrayBuffer], 'payload.jpg', { type: 'image/jpeg' }),
        new File([missingAae.buffer as ArrayBuffer], 'IMG_9999.AAE', { type: 'application/octet-stream' }),
      ];

      const dt = new DataTransfer();
      for (const f of files) dt.items.add(f);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await expect(page.locator('text=transparent.png').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Ext Mismatch').first()).toBeVisible();
    await expect(page.locator('text=AAE · Missing Original').first()).toBeVisible();
    await expect(page.locator('text=Failed').first()).toBeVisible();

    // Test Isolate Unmatched AAE filter button
    await page.locator('button', { hasText: 'Isolate Unmatched' }).click();
    await expect(page.locator('text=IMG_9999.AAE').first()).toBeVisible();
    await expect(page.locator('text=transparent.png')).not.toBeVisible();

    // Open AAE Inspector & manually associate IMG_9999.AAE -> IMG_2020.JPG
    await page.locator('button', { hasText: 'Resolve' }).first().click();
    const aaeModal = page.locator('div[role="dialog"]', { hasText: 'Apple AAE Sidecar: IMG_9999.AAE' });
    await expect(aaeModal).toBeVisible();
    const selectCandidate = aaeModal.locator('select');
    const optVal = await selectCandidate.locator('option', { hasText: 'IMG_2020.JPG' }).getAttribute('value');
    await selectCandidate.selectOption(optVal!);
    await aaeModal.locator('button', { hasText: 'Save Association' }).click();

    // Return to All filter & verify manual link made it matched
    await page.locator('button', { hasText: /All \(5\)/ }).first().click();
    await expect(page.locator('text=AAE · Matched').first()).toBeVisible();

    // Convert remaining 3 valid images (transparent.png, disguised.png, IMG_2020.JPG) -> JPG
    await page.locator('button', { hasText: /Convert 3 Images/i }).first().click();
    const summaryDialog = page.locator('div[role="dialog"]', { hasText: 'Batch Conversion Summary' });
    await expect(summaryDialog).toBeVisible({ timeout: 20000 });
    await summaryDialog.locator('button', { hasText: 'Done' }).click();

    // Download ZIP and verify transparent PNG->JPG flattened with white background (#FFFFFF at top-left pixel 0,0)
    const [zipDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('button', { hasText: 'Download All ZIP' }).first().click(),
    ]);
    const zipPath = testInfo.outputPath('mixed-out.zip');
    await zipDl.saveAs(zipPath);
    const entries = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
    expect(entries['transparent.jpg']).toBeDefined();
    expect(entries['disguised.jpg']).toBeDefined();
    expect(entries['IMG_2020.jpg']).toBeDefined();

    // Verify white matte pixel (0,0) inside browser canvas decoding transparent.jpg!
    const topLeftPixel = await page.evaluate(async b64 => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([arr], { type: 'image/jpeg' }));
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      bmp.close();
      return [data[0], data[1], data[2]];
    }, Buffer.from(entries['transparent.jpg']!).toString('base64'));

    // Top-left transparent area should be nearly pure white [255,255,255] after JPEG compression
    expect(topLeftPixel[0]).toBeGreaterThan(245);
    expect(topLeftPixel[1]).toBeGreaterThan(245);
    expect(topLeftPixel[2]).toBeGreaterThan(245);
  });

  test('3. Processes a 100-image batch smoothly with virtualized queue, real Web Workers, and verified ZIP output', async ({
    page,
  }, testInfo) => {
    await page.goto('/tools/image-converter');
    await expect(page.locator('text=Detected Codecs:')).toBeVisible();

    // Synthesize 100 unique real valid 24x24 PNG files directly in browser and import
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d')!;

      const dt = new DataTransfer();
      for (let i = 0; i < 100; i++) {
        ctx.fillStyle = `rgb(${(i * 19) % 255}, ${(i * 47) % 255}, ${(i * 83) % 255})`;
        ctx.fillRect(0, 0, 24, 24);
        const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        dt.items.add(
          new File([bytes], `batch_${String(i + 1).padStart(3, '0')}.png`, {
            type: 'image/png',
          })
        );
      }
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await expect(page.locator('button', { hasText: /Convert 100 Images/i }).first()).toBeVisible({
      timeout: 20000,
    });

    // Verify virtualized queue does NOT render all 100 rows in the DOM at once
    const renderedCheckboxes = await page.locator('input[type="checkbox"][aria-label^="Select batch_"]').count();
    expect(renderedCheckboxes).toBeGreaterThan(3);
    expect(renderedCheckboxes).toBeLessThan(35);

    // Run 100-image batch conversion -> WebP!
    await page.locator('button', { hasText: /WebP/i }).first().click();
    await page.locator('button', { hasText: /Convert 100 Images/i }).first().click();

    const summaryDialog = page.locator('div[role="dialog"]', { hasText: 'Batch Conversion Summary' });
    await expect(summaryDialog).toBeVisible({ timeout: 45000 });
    await summaryDialog.locator('button', { hasText: 'Done' }).click();

    const [zipDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('button', { hasText: 'Download All ZIP (100)' }).first().click(),
    ]);
    const zipPath = testInfo.outputPath('batch-100.zip');
    await zipDl.saveAs(zipPath);
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
    const webpKeys = Object.keys(unzipped).filter(k => k.endsWith('.webp'));
    expect(webpKeys.length).toBe(100);
  });

  test('4. Mobile & Desktop Responsive Verification (320px, 375px, 390px, 768px, 1440px)', async ({
    page,
  }) => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/tools/image-converter');
      await expect(page.locator('h1', { hasText: 'Image Converter' })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow, `Empty state horizontal overflow at ${vp.width}px`).toBe(false);

      // Import 1 file to verify active queue + mobile Settings tab + sticky footer fit cleanly
      await page.locator('input[type="file"]').first().setInputFiles(HEIC_FIXTURE);
      await expect(page.locator('text=IMG_1001.HEIC')).toBeVisible();

      const overflowQueued = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowQueued, `Queued state horizontal overflow at ${vp.width}px`).toBe(false);

      if (vp.width < 1024) {
        await page.locator('button', { hasText: /Settings \(/i }).click();
        await expect(page.locator('text=Output Pipeline Settings')).toBeVisible();
        const overflowSettings = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflowSettings, `Mobile settings tab overflow at ${vp.width}px`).toBe(false);
      }
    }
  });
});
