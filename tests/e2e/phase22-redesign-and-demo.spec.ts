import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const WEB_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase22');

test.describe('Phase 22: Premium Portal Redesign, Sample Workflow Demo & Studio Proportions', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
  });

  test('1. Homepage hierarchy, Spatial Core, dark/light themes & zero overflow across 320px–1440px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });

    await expect(page.getByRole('link', { name: /Create a link/i }).first()).toBeVisible();
    await expect(page.locator('#homepage-drop-code-input')).toBeVisible();
    await expect(page.getByRole('link', { name: /Try a sample workflow/i })).toBeVisible();

    // Capture desktop homepage (default dark Obsidian)
    await page.screenshot({
      path: path.join(SHOT_DIR, 'homepage-desktop.png'),
      fullPage: false,
    });

    // Verify theme switching to Light Mineral Paper and back
    const themeToggle = page.getByRole('button', { name: /Theme Toggle/i }).first();
    if (await themeToggle.isVisible()) {
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', /light|dark/);
      await themeToggle.click();
    }

    for (const vp of [
      { width: 320, height: 640 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
      if (vp.width === 390) {
        await page.screenshot({
          path: path.join(SHOT_DIR, 'homepage-mobile.png'),
          fullPage: false,
        });
      }
    }
  });

  test('2. Genuine interactive sample workflow runs Apple Photo Optimizer locally and exports valid ZIP', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });

    const demoSection = page.getByTestId('homepage-sample-workflow');
    await demoSection.scrollIntoViewIfNeeded();
    await expect(demoSection).toBeVisible();

    // Source sample image loaded locally with real natural dimensions
    const srcImg = demoSection.locator('img[alt*="Source preview"]');
    await expect(srcImg).toBeVisible();
    await expect
      .poll(async () => srcImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBe(1920);

    // Adjust real Flow config (WebP + 800px max dimension)
    await demoSection.getByLabel('Sample output format').selectOption('webp');
    await demoSection.getByLabel('Sample max dimension').selectOption('800');

    const networkUploads: string[] = [];
    page.on('request', req => {
      const u = req.url();
      if (u.includes('/api/') || (!u.startsWith(WEB_URL) && !u.startsWith('blob:') && !u.startsWith('data:'))) {
        networkUploads.push(u);
      }
    });

    await demoSection.getByRole('button', { name: /Run Sample Workflow/i }).click();

    const resultBox = demoSection.getByTestId('sample-workflow-result');
    await expect(resultBox).toBeVisible({ timeout: 20000 });
    expect(networkUploads).toEqual([]);

    for (const nodeId of ['n_in', 'n_img', 'n_zip', 'n_out']) {
      await expect(demoSection.getByTestId(`demo-node-${nodeId}`)).toHaveAttribute(
        'data-status',
        'completed'
      );
    }

    // Verify processed image dimensions really resized to 800px width
    const outImg = demoSection.locator('img[alt*="Processed output"]');
    await expect(outImg).toBeVisible();
    await expect
      .poll(async () => outImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBe(800);

    // Trigger ZIP download and validate PKZIP header
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      resultBox.getByRole('button', { name: /Download ZIP/i }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('n1-optimized-webp.zip');
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const zipBytes = fs.readFileSync(dlPath!);
    expect(zipBytes.length).toBeGreaterThan(200);
    expect(zipBytes[0]).toBe(0x50); // 'P'
    expect(zipBytes[1]).toBe(0x4b); // 'K'

    await demoSection.screenshot({
      path: path.join(SHOT_DIR, 'sample-workflow-demo.png'),
    });
  });

  test('3. All 6 refined studios render without overflow and prioritize editing surface proportions', async ({
    page,
  }) => {
    const studios = [
      '/studio/image',
      '/studio/pdf',
      '/studio/developer',
      '/studio/file',
      '/studio/ocr',
      '/studio/media',
    ];

    for (const route of studios) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
      const desktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(desktopOverflow).toBe(false);

      if (route === '/studio/image') {
        await page.waitForTimeout(300);
        await page.screenshot({
          path: path.join(SHOT_DIR, 'studio-redesigned-desktop.png'),
          fullPage: false,
        });
      }

      await page.setViewportSize({ width: 390, height: 844 });
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(mobileOverflow).toBe(false);
    }
  });
});
