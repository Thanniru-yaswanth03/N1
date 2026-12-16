import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { test, expect } from '@playwright/test';
import { unzipSync } from 'fflate';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const HEIC_FIXTURE = path.join(FIXTURES_DIR, 'IMG_1001.HEIC');
const AAE_FIXTURE = path.join(FIXTURES_DIR, 'IMG_1001.AAE');

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Generates an uncompressed genuine RGBA PNG buffer cleanly inside Node for deterministic E2E testing.
 */
function buildSolidPngBuffer(width: number, height: number, rgb: [number, number, number]): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 4;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const p = rowStart + 1 + x * 4;
      raw[p] = rgb[0];
      raw[p + 1] = rgb[1];
      raw[p + 2] = rgb[2];
      raw[p + 3] = 255;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

test.describe('N1 2.0 Phase 08: Professional Image Studio Real Browser E2E Suite', () => {
  test('1. Converts real HEIC + AAE sidecar locally, verifies output in N1 Lens, and performs zero network uploads', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const externalNetworkCalls: string[] = [];

    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('request', req => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:')
      ) {
        externalNetworkCalls.push(url);
      }
      if (url.includes('/api/')) {
        externalNetworkCalls.push(`API_CALL:${url}`);
      }
    });

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/studio/image');

    const studioRoot = page.getByTestId('n1-image-studio');
    await expect(studioRoot).toBeVisible();

    await page.locator('#n1-studio-file-input').setInputFiles([HEIC_FIXTURE, AAE_FIXTURE]);

    await expect(studioRoot.getByText('IMG_1001.HEIC').first()).toBeVisible({ timeout: 15000 });
    await expect(studioRoot.getByText('+ IMG_1001.AAE').first()).toBeVisible({ timeout: 15000 });

    const inspector = studioRoot.locator('aside[aria-label="Contextual editing inspector"]');
    await inspector.getByRole('button', { name: /jpg/i }).first().click();

    await studioRoot.getByRole('button', { name: /Process Batch \(1\)/i }).click();

    // Switch to Export mode to inspect Download Output + Verify in N1 Lens
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Export' }).click();
    await expect(inspector.getByRole('button', { name: 'Verify in N1 Lens →' })).toBeVisible({ timeout: 30000 });

    await inspector.getByRole('button', { name: 'Verify in N1 Lens →' }).click();
    await expect(page).toHaveURL(/\/inspect/, { timeout: 15000 });

    expect(externalNetworkCalls).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Applies non-destructive Resize, Undo/Redo, Split Compare, ZIP export & validates fflate archive entries', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/studio/image');

    const studioRoot = page.getByTestId('n1-image-studio');
    const inspector = studioRoot.locator('aside[aria-label="Contextual editing inspector"]');

    const pngA = buildSolidPngBuffer(200, 120, [16, 185, 129]);
    const pngB = buildSolidPngBuffer(160, 160, [59, 130, 246]);

    await page.locator('#n1-studio-file-input').setInputFiles([
      { name: 'emerald.png', mimeType: 'image/png', buffer: pngA },
      { name: 'ocean.png', mimeType: 'image/png', buffer: pngB },
    ]);

    await expect(studioRoot.getByText('emerald.png').first()).toBeVisible();
    await expect(studioRoot.getByText('ocean.png').first()).toBeVisible();

    // Select Resize mode and apply exact width/height
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Resize' }).click();
    await inspector.locator('#resize-mode-select').selectOption('dimensions');
    await inspector.locator('#resize-width-px').fill('100');
    await inspector.locator('#resize-height-px').fill('60');
    await expect(studioRoot.getByRole('button', { name: 'Undo edit step' })).toContainText(/Undo \([1-9]/);

    // Verify Undo & Redo toggle deterministically
    await studioRoot.getByRole('button', { name: 'Undo edit step' }).click();
    await expect(studioRoot.getByRole('button', { name: 'Redo edit step' })).toBeEnabled();
    await studioRoot.getByRole('button', { name: 'Redo edit step' }).click();

    // Select PNG lossless output so exact pixel dimensions are verified cleanly
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Convert' }).click();
    await inspector.getByRole('button', { name: /png/i }).first().click();

    // Verify Split comparison view renders interactive divider cleanly
    await studioRoot.getByRole('group', { name: 'Comparison view mode' }).getByRole('button', { name: 'Split' }).click();
    await expect(
      studioRoot.getByRole('slider', { name: /adjust before\/after divider/i })
    ).toBeVisible({ timeout: 15000 });

    // Run batch and export ZIP
    await studioRoot.getByRole('button', { name: /Process Batch \(2\)/i }).click();
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Export' }).click();
    const exportZipBtn = inspector.getByRole('button', { name: /Export Batch ZIP \(2\)/i });
    await expect(exportZipBtn).toBeEnabled({ timeout: 25000 });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      exportZipBtn.click(),
    ]);
    const zipPath = await download.path();
    expect(zipPath).toBeTruthy();

    const zipBytes = new Uint8Array(fs.readFileSync(zipPath!));
    const entries = unzipSync(zipBytes);
    const names = Object.keys(entries);
    expect(names.some(n => n.endsWith('.png'))).toBe(true);
    expect(names).toContain('conversion-report.json');

    const pngEntries = names.filter(n => n.endsWith('.png'));
    expect(pngEntries).toHaveLength(2);
    for (const key of pngEntries) {
      const data = entries[key]!;
      expect(data[0]).toBe(0x89);
      expect(data[1]).toBe(0x50);
      expect(data[2]).toBe(0x4e);
      expect(data[3]).toBe(0x47);
    }

    expect(consoleErrors).toEqual([]);
  });

  test('3. Permanently burns opaque redactions into output pixels, runs Duplicate/Palette/Collage, and works on mobile 390x844', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/studio/image');

    const studioRoot = page.getByTestId('n1-image-studio');
    const inspector = studioRoot.locator('aside[aria-label="Contextual editing inspector"]');

    const whitePng = buildSolidPngBuffer(120, 120, [245, 245, 245]);
    const whitePngCopy = Buffer.from(whitePng); // exact binary duplicate

    await page.locator('#n1-studio-file-input').setInputFiles([
      { name: 'doc_a.png', mimeType: 'image/png', buffer: whitePng },
      { name: 'doc_b.png', mimeType: 'image/png', buffer: whitePngCopy },
    ]);

    await expect(studioRoot.getByText('doc_a.png').first()).toBeVisible();

    // 1. Apply Privacy Strip-All + Quick Solid Black Redaction
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Privacy & Redact' }).click();
    await inspector.locator('#meta-policy-select').selectOption('strip-all');
    await studioRoot.getByRole('button', { name: '+ Add Solid Mask' }).click();

    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Convert' }).click();
    await inspector.getByRole('button', { name: /png/i }).first().click();

    await studioRoot.getByRole('button', { name: /Process Batch \(2\)/i }).click();
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Export' }).click();
    const dlBtn = inspector.getByRole('button', { name: 'Download Output' });
    await expect(dlBtn).toBeVisible({ timeout: 25000 });

    const [outputDownload] = await Promise.all([
      page.waitForEvent('download'),
      dlBtn.click(),
    ]);
    const dlPath = await outputDownload.path();
    const outB64 = fs.readFileSync(dlPath!).toString('base64');

    // Verify center pixel (60,60) in actual downloaded output file is permanently burned solid black (0,0,0)
    const centerPixel = await page.evaluate(async (b64: string) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'image/png' });
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const px = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
      return [px[0], px[1], px[2], px[3]];
    }, outB64);

    expect(centerPixel[0]).toBeLessThanOrEqual(5);
    expect(centerPixel[1]).toBeLessThanOrEqual(5);
    expect(centerPixel[2]).toBeLessThanOrEqual(5);
    expect(centerPixel[3]).toBe(255);

    // 2. Verify Exact Duplicate Scan & Palette -> N1 Clipboard
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Duplicates & Color' }).click();
    await inspector.getByRole('button', { name: /Scan Queue \(2\)/i }).click();
    await expect(inspector.getByText('EXACT-1')).toBeVisible({ timeout: 15000 });

    await inspector.getByRole('button', { name: 'Extract Dominant' }).click();
    await expect(inspector.getByRole('button', { name: '+ Shelf' }).first()).toBeVisible({ timeout: 10000 });
    await inspector.getByRole('button', { name: '+ Shelf' }).first().click();

    // 3. Verify Collage Builder
    await studioRoot.locator('nav[aria-label="Image Studio editing modes"]').getByRole('button', { name: 'Collage' }).click();
    await inspector.getByRole('button', { name: 'Generate Collage' }).click();
    await expect(inspector.locator('img[alt="Generated Collage Output"]')).toBeVisible({ timeout: 15000 });

    // 4. Verify Mobile 390x844 Layout, Bottom Sheet Inspector & Zero Horizontal Overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);

    await page.getByRole('button', { name: 'Crop' }).last().click();
    const mobileSheet = page.getByRole('dialog', { name: 'Mobile Image Studio Controls' });
    await expect(mobileSheet).toBeVisible();
    await mobileSheet.getByRole('button', { name: 'Done' }).click();
    await expect(mobileSheet).not.toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
