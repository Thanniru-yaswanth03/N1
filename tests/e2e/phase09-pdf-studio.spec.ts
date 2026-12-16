import fs from 'node:fs';
import zlib from 'node:zlib';
import { test, expect } from '@playwright/test';
import { PDFDocument, PageSizes, StandardFonts } from 'pdf-lib';
import { unzipSync } from 'fflate';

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

function makePngBuffer(width: number, height: number, rgb: [number, number, number]): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rowStride = 1 + width * 4;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowStride] = 0;
    for (let x = 0; x < width; x++) {
      const p = y * rowStride + 1 + x * 4;
      raw[p] = rgb[0];
      raw[p + 1] = rgb[1];
      raw[p + 2] = rgb[2];
      raw[p + 3] = 255;
    }
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

async function makeTextPdfBuffer(title: string, lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('Playwright Author');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < lines.length; i++) {
    const p = doc.addPage(PageSizes.A4);
    p.drawText(lines[i]!, { x: 48, y: 740, size: 16, font });
  }
  return Buffer.from(await doc.save());
}

test.describe('N1 2.0 Phase 09: Professional PDF Studio Real Browser E2E Suite', () => {
  test('1. Merges PDFs, reorders, rotates, inserts blank page, annotates/signs, strips metadata, exports valid PDF & hands off to N1 Lens with zero uploads', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedRequests: string[] = [];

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
        unexpectedRequests.push(url);
      }
      if (url.includes('/api/')) {
        unexpectedRequests.push(`API:${url}`);
      }
    });

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/studio/pdf');

    const root = page.getByTestId('n1-pdf-studio');
    await expect(root).toBeVisible();

    const pdfA = await makeTextPdfBuffer('Report Part A', ['Hello Alpha Page One', 'Hello Alpha Page Two']);
    const pdfB = await makeTextPdfBuffer('Appendix B', ['Appendix Page Three']);

    await page.locator('#n1-pdf-file-input').setInputFiles([
      { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: pdfA },
      { name: 'beta.pdf', mimeType: 'application/pdf', buffer: pdfB },
    ]);

    const rail = root.locator('aside[aria-label="PDF Studio Page Thumbnails"]');
    await expect(rail.getByText('Pages (3)')).toBeVisible({ timeout: 20000 });

    // Reorder page 3 up and rotate page 1
    await rail.getByRole('button', { name: 'Move page 3 up' }).click();
    await rail.getByRole('button', { name: 'Rotate page 1 right 90 degrees' }).click();

    // Insert Blank A4 page
    const inspector = root.locator('aside[aria-label="PDF Studio Inspector"]');
    await inspector.getByRole('button', { name: '+ A4' }).click();
    await expect(rail.getByText('Pages (4)')).toBeVisible();

    // Add Annotation + Typed Visual Signature + Watermark
    const nav = root.locator('nav[aria-label="PDF Studio editing modes"]');
    await nav.getByRole('button', { name: 'Annotate & Sign' }).click();
    await inspector.getByRole('button', { name: '+ Text Note' }).click();
    await inspector.getByRole('button', { name: 'Typed' }).click();
    await inspector.getByRole('button', { name: 'Place Typed Sig' }).click();

    // Strip metadata
    await nav.getByRole('button', { name: 'Metadata & Safety' }).click();
    await inspector.locator('input[type="checkbox"]').first().check();

    // Export Edited PDF and independently inspect generated file bytes
    await root.getByRole('button', { name: /Export PDF \(4p\)/i }).click();
    const dlBtn = root.getByRole('button', { name: 'Download Output' });
    await expect(dlBtn).toBeVisible({ timeout: 25000 });

    const [dl] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    const dlPath = await dl.path();
    const outBytes = fs.readFileSync(dlPath!);
    const parsedOut = await PDFDocument.load(outBytes);
    expect(parsedOut.getPageCount()).toBe(4);
    expect(parsedOut.getTitle() ?? '').toBe('');

    // Verify N1 Lens handoff
    await root.getByRole('button', { name: 'Verify in N1 Lens →' }).click();
    await expect(page).toHaveURL(/\/inspect/, { timeout: 15000 });

    expect(unexpectedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Converts Images -> PDF -> PNG ZIP, extracts embedded text, warns cleanly on scanned/image PDF, optimizes size, and adapts to 390x844 mobile', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/studio/pdf');

    const root = page.getByTestId('n1-pdf-studio');
    const nav = root.locator('nav[aria-label="PDF Studio editing modes"]');
    const inspector = root.locator('aside[aria-label="PDF Studio Inspector"]');

    // 1. Convert 2 PNG images to PDF
    await nav.getByRole('button', { name: 'Images → PDF' }).click();
    await inspector.locator('#pdf-studio-img-input').setInputFiles([
      { name: 'card1.png', mimeType: 'image/png', buffer: makePngBuffer(180, 120, [16, 185, 129]) },
      { name: 'card2.png', mimeType: 'image/png', buffer: makePngBuffer(120, 180, [59, 130, 246]) },
    ]);
    await expect(inspector.getByRole('button', { name: /Build & Open PDF \(2 Images\)/i })).toBeEnabled();
    await inspector.getByRole('button', { name: /Build & Open PDF \(2 Images\)/i }).click();

    await expect(root.locator('aside[aria-label="PDF Studio Page Thumbnails"]').getByText('Pages (2)')).toBeVisible({
      timeout: 20000,
    });

    // 2. Scanned/image-only PDF text extraction reports honest non-OCR notice
    await nav.getByRole('button', { name: 'Extract Text' }).click();
    await inspector.getByRole('button', { name: /Extract Whole PDF/i }).click();
    await expect(inspector.getByText(/Phase 12 Local OCR/i)).toBeVisible({ timeout: 15000 });

    // 3. Render PDF Pages -> PNG ZIP and unzip verify
    await nav.getByRole('button', { name: 'PDF → Images' }).click();
    await inspector.getByRole('button', { name: /Render Pages to PNG/i }).click();
    const zipBtn = inspector.getByRole('button', { name: /Download ZIP \(2\)/i });
    await expect(zipBtn).toBeVisible({ timeout: 25000 });

    const [zipDl] = await Promise.all([page.waitForEvent('download'), zipBtn.click()]);
    const zipEntries = unzipSync(new Uint8Array(fs.readFileSync((await zipDl.path())!)));
    const keys = Object.keys(zipEntries);
    expect(keys).toHaveLength(2);
    expect(zipEntries[keys[0]!]![0]).toBe(0x89);
    expect(zipEntries[keys[0]!]![1]).toBe(0x50);

    // 4. Lossless structural compression reports honest byte comparison
    await nav.getByRole('button', { name: 'Compress' }).click();
    await inspector.getByRole('button', { name: /Optimize PDF Now/i }).click();
    await expect(inspector.getByText(/Selectable Text: Preserved/i)).toBeVisible({ timeout: 20000 });

    // 5. Mobile 390x844 bottom sheet & zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);

    await page.getByRole('button', { name: 'Compress' }).last().click();
    const sheet = page.getByRole('dialog', { name: 'Mobile PDF Studio Controls' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).not.toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
