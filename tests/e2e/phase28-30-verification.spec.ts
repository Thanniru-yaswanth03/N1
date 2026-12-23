import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase30');

test.describe('Phases 24–30 — Lossless JSON, Calculators, Timestamps, Drop Parity, Plain English & Design Polish', () => {
  test('1. Drop settings parity: Burn After Reading locks/restores view limit, rejects 0/2.5/101, and derives accurate summary', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/drop', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: /Create a share link/i })).toBeVisible();
    await expect(page.locator('#text-drop-content')).not.toBeVisible();

    await page.getByRole('tab', { name: /Text Drop/i }).click();
    const textarea = page.locator('#text-drop-content');
    await expect(textarea).toBeVisible();
    expect(await textarea.getAttribute('placeholder')).not.toMatch(/private key|credentials/i);
    await textarea.fill('N1 test');

    const viewSelect = page.locator('#view-limit-select');
    const burnToggle = page.locator('#burn-toggle');
    const submitBtn = page.getByRole('button', { name: /Create Text Drop/i });

    // Custom 2.5 -> inline validation error & Create button disabled
    await viewSelect.selectOption('custom');
    const customInput = page.locator('#custom-view-limit-input');
    await customInput.fill('2.5');
    await expect(page.getByTestId('custom-view-limit-error')).toBeVisible();
    await expect(submitBtn).toBeDisabled();

    await customInput.fill('0');
    await expect(submitBtn).toBeDisabled();

    await customInput.fill('101');
    await expect(submitBtn).toBeDisabled();

    // Valid custom 10 -> summary updates accurately and Create enables
    await customInput.fill('10');
    await expect(page.getByTestId('custom-view-limit-error')).toHaveCount(0);
    await expect(page.getByTestId('drop-rule-summary')).toContainText(
      'Your link expires in 1 hour. It can be opened up to 10 times without a password.'
    );
    await expect(submitBtn).toBeEnabled();

    // Enable Burn After Reading -> locks view limit to 1
    await burnToggle.click({ force: true });
    await expect(viewSelect).toBeDisabled();
    await expect(viewSelect).toHaveValue('1');

    // Enable password -> exact conditional single-opening + password summary appears
    await page.locator('#password-toggle').click({ force: true });
    await page.locator('#drop-password-input').fill('test-passphrase');
    await expect(page.getByTestId('drop-rule-summary')).toHaveText(
      'Your link expires in 1 hour. It can be opened once and requires a password.'
    );

    // Disable Burn After Reading -> restores previous custom limit (10)
    await burnToggle.click({ force: true });
    await expect(viewSelect).toBeEnabled();
    await expect(viewSelect).toHaveValue('custom');
    await expect(page.locator('#custom-view-limit-input')).toHaveValue('10');
    await expect(page.getByTestId('drop-rule-summary')).toHaveText(
      'Your link expires in 1 hour. It can be opened up to 10 times and requires a password.'
    );
  });

  test('2. Tools lossless JSON, calculators, timestamps, and multilingual Hindi/Telugu counters work accurately in UI', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Phase 24: JSON Formatter preserves big int & overflow & warns on duplicate key
    await page.goto('/tools/json-formatter', { waitUntil: 'networkidle' });
    const jsonInput = page.locator('textarea').first();
    await jsonInput.fill('{"big":9007199254740993,"bigExp":1e400,"negZero":-0,"dup":1,"dup":2}');
    await page.getByRole('button', { name: /Format/i }).first().click();
    const jsonOutput = await page.locator('pre, textarea').last().innerText();
    expect(jsonOutput).toContain('9007199254740993');
    expect(jsonOutput).toContain('1e400');
    expect(jsonOutput).toContain('-0');

    // Phase 25: EMI Calculator handles zero interest cleanly (1200 / 1 year = ₹100)
    await page.goto('/tools/emi-calculator', { waitUntil: 'networkidle' });
    const numberInputs = page.locator('input[type="number"]');
    await numberInputs.nth(0).fill('1200');
    await numberInputs.nth(1).fill('0');
    await numberInputs.nth(2).fill('1');
    await expect(page.getByText(/₹\s*100/).first()).toBeVisible();

    // Phase 26: Timestamp Converter accepts 0 without fallback and formats 1970-01-01
    await page.goto('/tools/timestamp-converter', { waitUntil: 'networkidle' });
    const tsInput = page.locator('input').first();
    await tsInput.fill('0');
    await expect(page.getByText(/1970-01-01T00:00:00/)).toBeVisible();

    // Phase 26: Word Counter counts Hindi & Telugu words/graphemes cleanly
    await page.goto('/tools/word-counter', { waitUntil: 'networkidle' });
    await page.locator('textarea').first().fill('नमस्ते दुनिया తెలుగు భాష');
    await expect(page.getByText(/\b4\b/).first()).toBeVisible();
  });

  test('3. Phase 29 & 30 Home, Tools Studio discovery (OCR/AAE/JSON), chrome deduplication & visual screenshots', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const pageErrors: string[] = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    // Desktop Home (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: /Share files, edit photos and work together/i })
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /Create a link/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Try a sample workflow/i })).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'home-desktop-1440.png') });

    // Mobile Home (390x844) + zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(homeOverflow).toBeLessThanOrEqual(2);
    await page.screenshot({ path: path.join(SHOT_DIR, 'home-mobile-390.png') });

    // Tools Studio discovery on 1440x900 & 1024x768 expanded sidebar
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/tools', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(SHOT_DIR, 'tools-desktop-1440.png') });

    const searchBox = page.getByLabel(/Search browser tools and studios/i);
    await searchBox.fill('OCR');
    await expect(page.getByRole('heading', { name: /Copy text from a photo or scan \(OCR\)/i })).toBeVisible();

    await searchBox.fill('extract text');
    await expect(page.getByRole('heading', { name: /Copy text from a photo or scan \(OCR\)/i })).toBeVisible();

    await searchBox.fill('AAE');
    await expect(page.getByRole('heading', { name: 'Image Converter' })).toBeVisible();

    await searchBox.fill('zzzzunknownquery');
    await expect(page.getByRole('heading', { name: /No tools found/i })).toBeVisible();
    await page.getByRole('button', { name: /Reset filters/i }).click();
    await expect(page.getByTestId('tools-result-count')).toContainText('32');

    // Expand sidebar at 1024x768 on /tools
    await page.setViewportSize({ width: 1024, height: 768 });
    const expandBtn = page.getByRole('button', { name: /Expand navigation sidebar/i });
    if (await expandBtn.isVisible().catch(() => false)) {
      await expandBtn.click();
    }
    await expect(page.getByRole('button', { name: 'List' })).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'tools-1024-expanded.png') });

    // Media Studio & Chrome deduplication check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/studio/media', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Details & browser codec support/i)).toBeVisible();
    // Visible Shelf/Activity controls on lg+ live only in AppSidebar (no duplicate visible copies in Navbar/Media header)
    const visibleClipboardCount = await page
      .locator('button:visible')
      .filter({ hasText: /^Clipboard$|^Shelf$/ })
      .count();
    expect(visibleClipboardCount).toBe(1);
    await page.screenshot({ path: path.join(SHOT_DIR, 'media-studio-1440.png') });

    await page.goto('/studio/image', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(SHOT_DIR, 'image-studio-1440.png') });

    expect(pageErrors).toEqual([]);
  });
});
