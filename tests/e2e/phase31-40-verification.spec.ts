import { test, expect } from '@playwright/test';

const BASE = 'http://localhost:3000';

test.describe('Phases 31–40 — Search, One-Tap Access, Board Hub, Slug & Slider Precision', () => {
  test('Home inline task search & direct shortcuts route immediately', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });

    await expect(page.getByText('What do you want to do?')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Compress photo' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Photos to PDF' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Merge PDFs' })).toBeVisible();

    const search = page.getByLabel('What do you want to do?');
    await search.fill('compress image');
    await expect(page.getByRole('link', { name: /Image Compressor/i }).first()).toBeVisible();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/tools\/image-compressor/);
  });

  test('/tools task-aware search handles synonyms, Studios, and filter recovery', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/tools`, { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: 'All tools' })).toBeVisible();
    const search = page.getByLabel('Search browser tools and studios');

    await search.fill('compress image');
    await expect(page.getByText(/Image Compressor/i).first()).toBeVisible();

    await search.fill('photo to pdf');
    await expect(page.getByText(/JPG to PDF/i).first()).toBeVisible();

    await search.fill('ocr');
    await expect(page.getByText(/Copy text from a photo or scan/i).first()).toBeVisible();

    await search.fill('merge pdf');
    await expect(page.getByText(/Merge PDFs/i).first()).toBeVisible();

    // Filter recovery when category hides match
    await page.getByRole('button', { name: /Developer Tools \(11\)/i }).click();
    await search.fill('compress image');
    await expect(page.getByRole('button', { name: /Show results in all tools/i })).toBeVisible();
    await page.getByRole('button', { name: /Show results in all tools/i }).click();
    await expect(page.getByText(/Image Compressor/i).first()).toBeVisible();
  });

  test('/board puts Join a board near the top on 390x844 mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/board`, { waitUntil: 'domcontentloaded' });

    const joinInput = page.locator('#board-join-code');
    await expect(joinInput).toBeVisible();
    const joinBox = await joinInput.boundingBox();
    const createBtn = page.getByRole('button', { name: /Create Shared Board/i });
    const createBox = await createBtn.boundingBox();
    expect(joinBox).not.toBeNull();
    expect(createBox).not.toBeNull();
    expect((joinBox?.y ?? 9999)).toBeLessThan(createBox?.y ?? 0);

    await joinInput.fill('12');
    await page.getByRole('button', { name: /^Join$/i }).click();
    await expect(page.locator('p[role="alert"]')).toContainText(/6-character/i);
  });

  test('Slug generator preserves Unicode Telugu by default and warns in ASCII-only mode', async ({ page }) => {
    await page.goto(`${BASE}/tools/slug-generator`, { waitUntil: 'domcontentloaded' });
    const input = page.locator('#slug-input');
    await input.fill('Hello, హైదరాబాద్!');
    await expect(page.locator('span.select-all')).toContainText('హైదరాబాద్');

    await page.getByLabel(/ASCII only/i).check();
    await expect(page.getByText(/Non-ASCII characters were removed/i)).toBeVisible();
    await expect(page.locator('span.select-all')).toHaveText('hello');
  });

  test('Sample workflow quality slider uses step=0.01 for exact integer percentages', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const slider = page.getByLabel('Sample quality');
    await expect(slider).toHaveAttribute('step', '0.01');
  });
});
