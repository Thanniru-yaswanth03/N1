import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const localRequire = createRequire(__filename);
const { PDFDocument } = localRequire(
  localRequire.resolve('pdf-lib', { paths: [path.resolve(process.cwd(), 'apps/web')] })
) as typeof import('pdf-lib');

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

async function renderCanvasPngBuffer(
  page: import('@playwright/test').Page,
  textLines: string[],
  fontCss = 'bold 46px Arial, "Nirmala UI", sans-serif'
): Promise<Buffer> {
  const arr = await page.evaluate(
    ({ lines, font }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 780;
      canvas.height = 240;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.font = font;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 44, 88 + idx * 72);
      });
      return new Promise<number[]>(resolve => {
        canvas.toBlob(async blob => {
          const buf = await blob!.arrayBuffer();
          resolve(Array.from(new Uint8Array(buf)));
        }, 'image/png');
      });
    },
    { lines: textLines, font: fontCss }
  );
  return Buffer.from(arr);
}

test.describe('N1 2.0 Phase 12: Local OCR Studio E2E Verification', () => {
  test('1. Recognizes English/Hindi/Telugu locally, supports preprocessing, PDF OCR, exports & Lens handoff without document uploads', async ({
    page,
  }) => {
    test.setTimeout(150000);
    const unauthorizedNetworkRequests: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('pageerror', err => {
      pageErrors.push(err.message);
    });
    page.on('console', msg => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Upstream Tesseract.js 4.0.0_best_int LSTM packs emit harmless C++ stderr parameter notices on hin/tel
        if (!text.startsWith('Warning: Parameter not found:')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('request', req => {
      const url = req.url();
      // Only localhost/127.0.0.1, blob/data, or official Tesseract traineddata CDN reads (GET) are allowed
      const isLocal =
        url.startsWith(WEB_URL) ||
        url.startsWith('http://127.0.0.1') ||
        url.startsWith('http://localhost') ||
        url.startsWith('blob:') ||
        url.startsWith('data:');
      const isTrustedLangPack =
        req.method() === 'GET' &&
        url.startsWith('https://cdn.jsdelivr.net/npm/@tesseract.js-data/');
      if (!isLocal && !isTrustedLangPack) {
        unauthorizedNetworkRequests.push(`${req.method()} ${url}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/studio/ocr`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Extract text from images and PDFs \(OCR\)/i })).toBeVisible();

    // Generate crisp real English PNG
    const englishPng = await renderCanvasPngBuffer(page, ['N1 LOCAL OCR', 'REPORT 2026']);
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'english-receipt.png',
      mimeType: 'image/png',
      buffer: englishPng,
    });

    // Enable grayscale preprocessing & run local English OCR
    await page.getByLabel('Grayscale').check();
    await page.getByRole('button', { name: 'Run Local OCR' }).click();

    const textArea = page.getByLabel('Editable OCR recognized text');
    await expect(textArea).toHaveValue(/LOCAL|OCR|REPORT/i, { timeout: 60000 });

    // Search & edit recognized text
    await page.getByLabel('Search recognized text').fill('LOCAL');
    await expect(page.getByText(/1 hit/i)).toBeVisible();

    // Export TXT, JSON & Searchable PDF and validate actual output downloads
    const [txtDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export .TXT' }).click(),
    ]);
    expect(txtDl.suggestedFilename()).toBe('english-receipt-ocr.txt');

    const [jsonDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export .JSON' }).click(),
    ]);
    const jsonPath = await jsonDl.path();
    const parsedJson = JSON.parse(fs.readFileSync(jsonPath!, 'utf8'));
    expect(parsedJson.schemaVersion).toBe('n1.ocr.v1');
    expect(parsedJson.pages[0].wordsCount).toBeGreaterThan(0);

    const [pdfDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Searchable PDF' }).click(),
    ]);
    const pdfPath = await pdfDl.path();
    const exportedPdfBytes = fs.readFileSync(pdfPath!);
    expect(exportedPdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // Create a genuine image-only scanned PDF in Node (zero embedded text layer)
    const scannedDoc = await PDFDocument.create();
    const embeddedPng = await scannedDoc.embedPng(englishPng);
    const scannedPage = scannedDoc.addPage([780, 240]);
    scannedPage.drawImage(embeddedPng, { x: 0, y: 0, width: 780, height: 240 });
    const scannedPdfBytes = Buffer.from(await scannedDoc.save());

    await fileInput.setInputFiles({
      name: 'scanned-page.pdf',
      mimeType: 'application/pdf',
      buffer: scannedPdfBytes,
    });
    await page.getByRole('button', { name: /OCR Page 1/i }).click();
    await expect(textArea).toHaveValue(/LOCAL|OCR|REPORT/i, { timeout: 60000 });

    // Verify Hindi (Devanagari) & Telugu language packs load and execute cleanly without errors
    const hindiPng = await renderCanvasPngBuffer(page, ['नमस्ते भारत'], '44px "Nirmala UI", sans-serif');
    await fileInput.setInputFiles({
      name: 'hindi-sample.png',
      mimeType: 'image/png',
      buffer: hindiPng,
    });
    await page.getByLabel(/Hindi/).check();
    await page.getByLabel(/English/).uncheck();
    await page.getByRole('button', { name: 'Run Local OCR' }).click();
    await expect(page.locator('li', { hasText: 'hindi-sample.png' })).toContainText('done', {
      timeout: 60000,
    });

    const teluguPng = await renderCanvasPngBuffer(page, ['తెలుగు'], '44px "Nirmala UI", sans-serif');
    await fileInput.setInputFiles({
      name: 'telugu-sample.png',
      mimeType: 'image/png',
      buffer: teluguPng,
    });
    await page.getByLabel(/Telugu/).check();
    await page.getByLabel(/Hindi/).uncheck();
    await page.getByRole('button', { name: 'Run Local OCR' }).click();
    await expect(page.locator('li', { hasText: 'telugu-sample.png' })).toContainText('done', {
      timeout: 60000,
    });

    await expect(textArea).not.toHaveValue('', { timeout: 10000 });

    // Select first English item again and capture desktop screenshot + verify Lens handoff
    await page.getByRole('button', { name: /^english-receipt\.png/ }).click();
    fs.mkdirSync('docs/screenshots/n1-v2-phase12', { recursive: true });
    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase12/ocr-desktop.png', fullPage: false });

    await page.getByRole('button', { name: 'Lens Inspect' }).click();
    await expect(page).toHaveURL(/\/inspect/);
    await expect(page.getByText('english-receipt.png').first()).toBeVisible();

    expect(unauthorizedNetworkRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Handles malformed files cleanly and passes mobile responsive 390x844 layout audit', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/studio/ocr`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Extract text from images and PDFs \(OCR\)/i })).toBeVisible();

    // Malformed / 0-byte file rejection check
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles([
      { name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) },
      { name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not-a-pdf') },
    ]);
    await expect(page.getByText(/Input check/i)).toBeVisible();

    // Valid PNG + Mobile view switcher + filter sheet check
    const samplePng = await renderCanvasPngBuffer(page, ['MOBILE TEST']);
    await fileInput.setInputFiles({
      name: 'mobile-scan.png',
      mimeType: 'image/png',
      buffer: samplePng,
    });

    await page.getByRole('button', { name: 'Preview & Crop' }).click();
    await page.getByRole('button', { name: 'Languages & Filters' }).click();
    await expect(page.getByRole('dialog', { name: 'OCR Languages and Preprocessing' })).toBeVisible();
    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase12/ocr-mobile.png', fullPage: false });
    await page.getByRole('button', { name: 'Done' }).click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
