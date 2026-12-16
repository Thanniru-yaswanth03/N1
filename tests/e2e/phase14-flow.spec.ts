import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const localRequire = createRequire(__filename);
const { unzipSync } = localRequire(
  localRequire.resolve('fflate', { paths: [path.resolve(process.cwd(), 'apps/web')] })
) as typeof import('fflate');

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

async function makeTestPng(page: import('@playwright/test').Page): Promise<Buffer> {
  const arr = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 100;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4f46e5';
    ctx.fillRect(0, 0, 160, 100);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('N1 FLOW', 30, 56);
    return new Promise<number[]>(resolve => {
      canvas.toBlob(async b => {
        resolve(Array.from(new Uint8Array(await b!.arrayBuffer())));
      }, 'image/png');
    });
  });
  return Buffer.from(arr);
}

test.describe('N1 2.0 Phase 14: N1 Flow Visual Workflow E2E Verification', () => {
  test('1. Executes Image->EXIF->ZIP, Images->PDF & JSON->CSV DAGs with real binary output checks', async ({
    page,
  }) => {
    test.setTimeout(90000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];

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
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/flow`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Flow Visual Automation' })).toBeVisible();

    const pngBuf = await makeTestPng(page);
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'photo-sample.png',
      mimeType: 'image/png',
      buffer: pngBuf,
    });

    // 1. Default starter workflow (Apple Photo Optimizer): Image Optimize -> EXIF Strip -> ZIP
    await page.getByRole('button', { name: 'Run Workflow' }).click();
    await expect(page.getByText('apple-photos-optimized.zip')).toBeVisible({ timeout: 25000 });

    const [zipDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download' }).first().click(),
    ]);
    const zipBytes = fs.readFileSync((await zipDl.path())!);
    const unzipped = unzipSync(new Uint8Array(zipBytes));
    expect(Object.keys(unzipped)).toContain('photo-sample-flow.jpg');

    fs.mkdirSync('docs/screenshots/n1-v2-phase14', { recursive: true });
    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase14/flow-desktop.png', fullPage: false });

    // 2. Images -> PDF starter template via Library & Presets modal
    await page.getByRole('button', { name: /Library & Save/i }).click();
    const dialog = page.getByRole('dialog', { name: /Workflow Library and Presets/i });
    await dialog.getByRole('button', { name: /Templates \(/i }).click();
    await dialog.getByRole('searchbox', { name: 'Filter library items' }).fill('Images to PDF');
    await dialog.getByRole('button', { name: 'Open in Editor' }).first().click();

    await page.getByRole('button', { name: 'Run Workflow' }).click();
    await expect(page.getByText('flow-compiled.pdf')).toBeVisible({ timeout: 20000 });
    const [pdfDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download' }).first().click(),
    ]);
    const pdfBytes = fs.readFileSync((await pdfDl.path())!);
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // 3. JSON -> CSV starter template
    await page.getByRole('button', { name: /Library & Save/i }).click();
    await dialog.getByRole('button', { name: /Templates \(/i }).click();
    await dialog.getByRole('searchbox', { name: 'Filter library items' }).fill('JSON to CSV');
    await dialog.getByRole('button', { name: 'Open in Editor' }).first().click();

    await page.getByRole('button', { name: 'Run Workflow' }).click();
    await expect(page.getByText('records.csv')).toBeVisible({ timeout: 15000 });
    const [csvDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download' }).first().click(),
    ]);
    const csvText = fs.readFileSync((await csvDl.path())!, 'utf8');
    expect(csvText).toContain('N1 Drop,local');

    // 4. Reject untrusted/invalid imported workflow JSON without executing
    const importInput = page.locator('input[accept*="json"]').first();
    await importInput.setInputFiles({
      name: 'bad.flow.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          schemaVersion: 'n1.flow.v1',
          id: 'bad',
          name: 'Bad',
          nodes: [{ id: 'x', typeId: 'flow.eval.js', label: 'X', position: { x: 0, y: 0 }, config: {} }],
          edges: [],
        })
      ),
    });
    await expect(page.getByText(/Rejected invalid workflow JSON/i)).toBeVisible();

    expect(externalRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Renders accessible step-based mobile Flow editor at 390x844 with zero overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/flow`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Flow Visual Automation' })).toBeVisible();

    await page.getByText('1. Photos Input').click();
    await expect(page.getByLabel('Selected node label')).toBeVisible();
    await page.getByLabel('Selected node label').fill('Mobile Staged Input');
    await page.getByRole('button', { name: /Steps \(/i }).click();
    await expect(page.getByText('1. Mobile Staged Input')).toBeVisible();

    await page.screenshot({ path: 'docs/screenshots/n1-v2-phase14/flow-mobile.png', fullPage: false });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
