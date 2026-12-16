import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

test.describe('N1 2.0 Phase 11: File Studio Real Browser Verification', () => {
  test('1. Stages files, renames with collision resolution, finds SHA-256 duplicates & verifies checksum locally', async ({
    page,
  }) => {
    const unexpectedRequests: string[] = [];
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', req => {
      const url = req.url();
      if (
        !url.startsWith(WEB_URL) &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost')
      ) {
        unexpectedRequests.push(url);
      }
    });

    await page.goto(`${WEB_URL}/studio/file`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 File Studio' })).toBeVisible();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles([
      { name: 'doc.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') },
      { name: 'doc-copy.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') },
      { name: 'other.txt', mimeType: 'text/plain', buffer: Buffer.from('xyz') },
    ]);
    await expect(page.getByText('3 staged')).toBeVisible();

    // Test Batch Rename collision resolution
    await page.getByLabel('Find substring or pattern').fill('-copy');
    await expect(page.getByText('doc (1).txt')).toBeVisible();

    // Test Duplicate Finder
    await page.getByRole('button', { name: /Duplicate Finder/i }).click();
    await page.getByRole('button', { name: 'Scan Staged Files' }).click();
    await expect(page.getByText('DUP-1')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('1 exact duplicate group(s)')).toBeVisible();

    // Test Integrity Verification ("abc" SHA-256 known vector)
    await page.getByRole('button', { name: /Integrity & Diff/i }).click();
    await page.getByRole('button', { name: /Compute Digests/i }).click();
    await expect(
      page.getByText(/ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad/i).first()
    ).toBeVisible({ timeout: 10000 });
    await page
      .getByLabel('Expected SHA-256 or SHA-512 checksum')
      .fill('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    await expect(page.getByText('MATCH (SHA-256)').first()).toBeVisible();

    expect(unexpectedRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Encrypts & decrypts file using Web Crypto AES-256-GCM, rejects wrong password & never saves passphrase', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/studio/file?mode=crypto`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 File Studio' })).toBeVisible();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles([
      { name: 'secret-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('top-secret-payload') },
    ]);

    await page
      .getByLabel('Encryption or decryption passphrase')
      .fill('E2E_Strong_Passphrase_!99');

    const [encDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Encrypt & Download/i }).click(),
    ]);
    const encPath = await encDownload.path();
    expect(encPath).toBeTruthy();

    // Switch to Decrypt and test wrong passphrase rejection + valid round-trip
    await page.getByRole('button', { name: 'Decrypt File' }).click();
    const cryptoPicker = page.locator('input[type="file"]').last();
    await cryptoPicker.setInputFiles(encPath!);

    await page.getByLabel('Encryption or decryption passphrase').fill('wrong-password');
    await page.getByRole('button', { name: /Verify Tag & Decrypt/i }).click();
    await expect(page.getByText(/Decryption failed/i)).toBeVisible({ timeout: 10000 });

    await page
      .getByLabel('Encryption or decryption passphrase')
      .fill('E2E_Strong_Passphrase_!99');
    const [decDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Verify Tag & Decrypt/i }).click(),
    ]);
    const decPath = await decDownload.path();
    expect(fs.readFileSync(decPath!, 'utf8')).toBe('top-secret-payload');

    const storage = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(storage).not.toContain('E2E_Strong_Passphrase_!99');
  });

  test('3. Responsive mobile sheet & desktop layout preserve zero overflow', async ({ page }) => {
    await page.goto(`${WEB_URL}/studio/file`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 File Studio' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(mobileOverflow).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: /Modules \(/i }).click();
    await expect(page.getByRole('button', { name: /AES-GCM/i }).first()).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(desktopOverflow).toBeLessThanOrEqual(1);
  });
});
