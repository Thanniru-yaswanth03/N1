import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase07');

// Real valid 4x4 PNG buffer
const PNG_SAMPLE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEUlEQVR4nGOQ2HIHjhiI4wAApRIagVgERBEAAAAASUVORK5CYII=',
  'base64'
);

test.describe('N1 2.0 Phase 07: N1 Lens, Smart Clipboard, N1 Activity & Full State Persistence', () => {
  test('1. Workflow A & E: N1 Lens format detection, SHA-256 duplicate grouping, handoff to Image Converter, N1 Activity output inspect', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost') && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('/inspect', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /Universal File Inspector/i })).toBeVisible();

    // Import two identical PNGs + one disguised HTML->JPG mismatch file
    await page.setInputFiles('#n1-lens-file-input', [
      { name: 'sample_a.png', mimeType: 'image/png', buffer: PNG_SAMPLE },
      { name: 'sample_b.png', mimeType: 'image/png', buffer: PNG_SAMPLE },
      {
        name: 'disguised.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('<!DOCTYPE html><html><script>window.__xss=1</script></html>'),
      },
    ]);

    await expect(page.getByText(/3 file\(s\) loaded/i)).toBeVisible();
    await expect(page.getByText('Extension Mismatch').first()).toBeVisible();

    // Compute batch SHA-256 and confirm DUP-1 grouping appears
    await page.getByRole('button', { name: 'Hash All (SHA-256)' }).click();
    await expect(page.getByText('DUP-1').first()).toBeVisible({ timeout: 15000 });

    // Select sample_a.png and verify image dimensions
    await page.locator('button', { hasText: 'sample_a.png' }).first().click();
    await expect(page.getByText('4 × 4 px')).toBeVisible();
    await expect(page.getByText(/Exact SHA-256/i).or(page.getByText('Verify against expected'))).toBeVisible();

    await page.screenshot({ path: path.join(SHOT_DIR, 'lens-desktop.png'), fullPage: false });

    // Send sample_a.png to Universal Image Converter in Workspace
    const converterRow = page.locator('div', { hasText: 'Batch convert, strip EXIF/GPS' }).filter({ has: page.getByRole('button', { name: 'Open →' }) }).last();
    await converterRow.getByRole('button', { name: 'Open →' }).click();
    await expect(page).toHaveURL(/\/workspace/);
    await expect(page.getByText('sample_a.png')).toBeVisible({ timeout: 15000 });

    // Convert to JPG/WebP and check N1 Activity task list
    const convertBtn = page.getByRole('button', { name: /^Convert \d+ Image/i }).first();
    await convertBtn.click();
    await expect(page.getByText(/Batch Ready: 1 converted/i)).toBeVisible({ timeout: 25000 });

    // Close the Batch Conversion Summary modal before opening N1 Activity
    const summaryDone = page.getByRole('button', { name: 'Done', exact: true });
    if (await summaryDone.isVisible().catch(() => false)) {
      await summaryDone.click();
    }

    // Open N1 Activity Drawer & verify real job + inspect output handoff back to N1 Lens
    await page.getByRole('button', { name: /Open N1 Activity/i }).first().click();
    const activityDialog = page.getByTestId('n1-activity-drawer');
    await expect(activityDialog).toBeVisible();
    await expect(activityDialog.getByText(/Local Image Format Conversion/i).first()).toBeVisible();

    await page.screenshot({ path: path.join(SHOT_DIR, 'activity-desktop.png'), fullPage: false });

    await activityDialog.getByRole('button', { name: 'Inspect Output' }).first().click();
    await expect(page).toHaveURL(/\/inspect/);
    await expect(page.getByText(/4 file\(s\) loaded/i)).toBeVisible({ timeout: 10000 });

    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(externalRequests).toEqual([]);
  });

  test('2. Workflow B & F: N1 Clipboard sensitivity masking, manual paste, handoff to JSON Formatter, zero localStorage leak', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/workspace', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: /Open N1 Clipboard/i }).first().click();
    const clipDialog = page.getByTestId('n1-clipboard-drawer');
    await expect(clipDialog).toBeVisible();

    // Add synthetic secret JWT -> verify masked by default & NOT leaked to localStorage
    await clipDialog.getByRole('button', { name: '+ Manual Paste' }).click();
    const syntheticJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzZWNyZXQiOiJwaGFzZTA3In0.sig1234567890';
    await clipDialog.getByLabel('Manual clipboard paste input').fill(syntheticJwt);
    await clipDialog.getByRole('button', { name: 'Save to Shelf' }).click();

    await expect(clipDialog.getByText('Sensitive Flag')).toBeVisible();
    await expect(clipDialog.getByText(syntheticJwt)).toHaveCount(0);

    const lsDump = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(lsDump).not.toContain(syntheticJwt);

    // Add JSON snippet and open inside JSON Formatter in Workspace
    await clipDialog.getByRole('button', { name: '+ Manual Paste' }).click();
    await clipDialog.getByLabel('Manual clipboard paste input').fill('{"phase":7,"local":true}');
    await clipDialog.getByRole('button', { name: 'Save to Shelf' }).click();

    await page.screenshot({ path: path.join(SHOT_DIR, 'clipboard-desktop.png'), fullPage: false });

    await clipDialog.getByRole('button', { name: 'Open Tab →' }).first().click();
    await expect(clipDialog).not.toBeVisible();
    await expect(page.locator('textarea').first()).toHaveValue('{"phase":7,"local":true}');
  });

  test('3. Phase 06 Eviction Fix: Opening 8 lightweight tools preserves inputs past 6-tab warm cache', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/workspace?tool=base64', { waitUntil: 'networkidle' });

    const b64Textarea = page.locator('textarea').first();
    await b64Textarea.fill('PRESERVED_PAST_EVICTION_07');

    // Open 7 more lightweight tools so Base64 is evicted from the 6-tab warm cache
    const others = [
      'URL Encoder',
      'SQL Formatter',
      'GST Calculator',
      'Character Counter',
      'URL Slug Generator',
      'Text Cleaner',
      'Case Converter',
    ];
    for (const title of others) {
      await page.getByRole('button', { name: '+ Open Tool' }).click();
      const modal = page.getByTestId('workspace-tool-launcher');
      await modal.getByLabel('Search registered tools').fill(title);
      await modal.locator('button', { hasText: title }).first().click();
    }

    // Switch back to Base64 tab and confirm input survived full eviction cleanly
    await page.getByRole('tab', { name: /Base64/i }).first().click();
    await expect(page.locator('textarea').first()).toHaveValue('PRESERVED_PAST_EVICTION_07');
  });

  test('4. Mobile Responsive Audit & Screenshots (390x844 Light & Dark Themes)', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/inspect', { waitUntil: 'networkidle' });
    await page.setInputFiles('#n1-lens-file-input', [
      { name: 'mobile_photo.png', mimeType: 'image/png', buffer: PNG_SAMPLE },
    ]);
    await expect(page.getByText('4 × 4 px')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOT_DIR, 'lens-mobile.png'), fullPage: false });

    // Light theme + Mobile Clipboard Sheet capture
    await page.getByLabel(/Current theme:/i).click();
    await page.getByRole('menuitemradio', { name: 'Light' }).click();
    await page.getByRole('button', { name: 'N1 Clipboard', exact: true }).click();
    await expect(page.getByTestId('n1-clipboard-drawer')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'clipboard-mobile-light.png'), fullPage: false });
    await page.keyboard.press('Escape');

    // Mobile Activity Sheet capture
    await page.getByRole('button', { name: 'N1 Activity', exact: true }).click();
    await expect(page.getByTestId('n1-activity-drawer')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'activity-mobile-light.png'), fullPage: false });
  });
});
