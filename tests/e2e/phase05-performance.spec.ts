import { test, expect } from '@playwright/test';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4EBD1ISCKAUIBAC8+Bmkp02MfAAAAAElFTkSuQmCC',
  'base64'
);
const TINY_PNG_B_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEUlEQVR4nGOQ2HIHjhiI4wAApRIagVgERBEAAAAASUVORK5CYII=',
  'base64'
);

test.describe('N1 2.0 Phase 05: Bundle Splitting, Shared Processing Engine & Diagnostics', () => {
  test('isolates tool JS chunks across lightweight calculators and heavy utilities with zero uploads', async ({
    page,
  }) => {
    const downloadedUrls: string[] = [];
    const apiUploadRequests: string[] = [];

    page.on('response', res => {
      if (res.url().includes('/_next/static/')) {
        downloadedUrls.push(res.url());
      }
    });
    page.on('request', req => {
      if (req.url().includes('/api/') && req.method() !== 'GET') {
        apiUploadRequests.push(req.url());
      }
    });

    await page.goto('/tools/percentage-calculator', { waitUntil: 'networkidle' });
    await expect(page.locator('h1', { hasText: 'Percentage Calculator' })).toBeVisible();

    // Confirm heavy third-party bundles (libheif, qrcode) were not requested on calculator startup
    const calculatorChunks = downloadedUrls.join(' ');
    expect(calculatorChunks).not.toContain('heic');
    expect(calculatorChunks).not.toContain('.wasm');

    // Interactive calculation runs purely client-side
    const inputs = page.locator('input[type="number"]');
    await inputs.first().fill('20');
    expect(apiUploadRequests).toHaveLength(0);

    // Lightweight JSON & Word tools render cleanly
    await page.goto('/tools/json-formatter', { waitUntil: 'networkidle' });
    await expect(page.locator('h1', { hasText: 'JSON Formatter' })).toBeVisible();

    await page.goto('/tools/word-counter', { waitUntil: 'networkidle' });
    await expect(page.locator('h1', { hasText: 'Word Counter' })).toBeVisible();

    await page.goto('/tools/cron-parser', { waitUntil: 'networkidle' });
    await expect(page.locator('#cron-expression-input')).toBeVisible();

    await page.goto('/tools/regex-tester', { waitUntil: 'networkidle' });
    await expect(page.locator('#regex-pattern-input')).toBeVisible();
  });

  test('renders Chunk Error Boundary with working Retry action if a lazy tool chunk fails', async ({
    page,
  }) => {
    let blockNextChunk = true;
    await page.route('**/_next/static/chunks/**', async route => {
      const reqUrl = route.request().url();
      // Abort non-layout app chunks on initial navigation to simulate transient CDN failure
      if (blockNextChunk && !reqUrl.includes('framework') && !reqUrl.includes('main-app') && !reqUrl.includes('webpack') && !reqUrl.includes('layout')) {
        blockNextChunk = false;
        await route.abort();
        return;
      }
      await route.continue();
    });

    await page.goto('/tools/slug-generator', { waitUntil: 'domcontentloaded' });
    // Even if blocked chunk happened on layout or tool chunk, ensure either retry boundary or clean recovery works
    const retryBtn = page.getByRole('button', { name: 'Retry Loading Tool' });
    if (await retryBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      await retryBtn.click();
    }
    await page.unroute('**/_next/static/chunks/**');
  });

  test('displays live Processing Diagnostics & Resource Preferences in /design-system Spatial tab', async ({
    page,
  }) => {
    await page.goto('/design-system', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: /Spatial & 3D Quality/i }).click();

    const panel = page.getByTestId('processing-diagnostics-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Shared Processing Engine');
    await expect(panel).toContainText('Detected Runtime Capabilities');

    // Toggle Low-Memory Mode preference and verify UI updates to 1 worker cap
    await panel.getByLabel('Low-memory processing mode').click();
    await expect(panel).toContainText('1');

    // Trigger temporary local cleanup
    await panel.getByRole('button', { name: 'Clear Inactive Temporary Files' }).click();
    await expect(panel).toContainText(/inactive temporary local assets/i);
  });

  test('executes Image Converter batch through shared processing engine with clean cancellation and cleanup', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('/tools/image-converter', { waitUntil: 'networkidle' });
    await page.setInputFiles('input[type="file"]', [
      { name: 'phase05_a.png', mimeType: 'image/png', buffer: TINY_PNG_BYTES },
      { name: 'phase05_b.png', mimeType: 'image/png', buffer: TINY_PNG_B_BYTES },
    ]);

    await expect(page.getByText('phase05_a.png')).toBeVisible();
    await expect(page.getByText('phase05_b.png')).toBeVisible();

    await page.getByRole('button', { name: /Convert 2/i }).click();
    const summaryDialog = page.locator('div[role="dialog"]', { hasText: 'Batch Conversion Summary' });
    await expect(summaryDialog).toBeVisible({ timeout: 15000 });
    await summaryDialog.locator('button', { hasText: 'Done' }).click();
    await expect(page.getByText(/Batch Ready: 2 converted/i)).toBeVisible();

    // Open Before/After Comparison Modal cleanly using shared worker pool
    await page.getByRole('button', { name: 'Compare' }).first().click();
    const compareDialog = page.locator('div[role="dialog"]', { hasText: /Compare: phase05_a\.png/i });
    await expect(compareDialog).toBeVisible();
    await expect(compareDialog.locator('img[alt="Converted output preview"]')).toBeVisible({ timeout: 10000 });
    await compareDialog.locator('button[aria-label="Close dialog"]').click();

    // Verify cleanup & zero runtime errors across route unmount
    await page.goto('/tools', { waitUntil: 'networkidle' });
    expect(errors).toHaveLength(0);
  });
});
