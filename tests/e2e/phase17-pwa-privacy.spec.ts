import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SCREENSHOT_DIR = resolve(process.cwd(), 'docs/screenshots/n1-v2-phase17');

test.describe('Phase 17 — Offline PWA, Session Recovery & Privacy Center', () => {
  test.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('installable manifest, active SW, offline pack download, genuine offline reload & command gating', async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let allowOfflineConsoleNoise = false;
    page.on('console', msg => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (allowOfflineConsoleNoise && (text.includes('ERR_INTERNET_DISCONNECTED') || text.includes('Failed to fetch RSC payload'))) {
          return;
        }
        if (text.includes('Clipboard')) return;
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', err => pageErrors.push(err.message));

    // 1. Manifest & PNG icon validation
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      display: string;
      start_url: string;
      icons: Array<{ src: string }>;
    };
    expect(manifestJson.display).toBe('standalone');
    expect(manifestJson.start_url).toBe('/');
    expect(manifestJson.icons.map(i => i.src)).toContain('/icon-192.png');
    expect(manifestJson.icons.map(i => i.src)).toContain('/icon-512.png');

    const icon192 = await request.get('/icon-192.png');
    expect(icon192.status()).toBe(200);

    // 2. Open Privacy Center on desktop, verify active Service Worker
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/privacy', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /Privacy Center/i })).toBeVisible();
    await expect(page.getByTestId('privacy-storage-summary')).toBeVisible();
    await expect(page.getByTestId('privacy-storage-breakdown')).toBeVisible();

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForTimeout(400);

    // Capture desktop screenshot
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'privacy-desktop.png'),
      fullPage: false,
    });

    // 3. Download explicit optional PDF worker pack into n1-offline-packs-v1
    const pdfBtn = page.getByTestId('offline-pack-btn-pdf-worker');
    await pdfBtn.click();
    await expect(page.getByTestId('offline-pack-pdf-worker')).toContainText(/Cached|Remove Pack/i, {
      timeout: 15000,
    });

    // 4. Warm /tools/json-formatter + idle Command Center chunk into SW shell cache
    await page.goto('/tools/json-formatter', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /JSON Formatter/i })).toBeVisible();
    await page.waitForTimeout(1500);

    // 5. Switch browser context OFFLINE genuinely & reload /tools/json-formatter
    allowOfflineConsoleNoise = true;
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: /JSON Formatter/i })).toBeVisible({
        timeout: 15000,
      });
      await expect(page.getByTestId('navbar-offline-badge')).toBeVisible();

      // Run JSON Formatter genuinely offline
      const inputBox = page.locator('textarea').first();
      await inputBox.fill('{"offline":true,"phase":17}');
      await page.getByRole('button', { name: /Format|Prettify/i }).first().click();
      await expect(page.locator('pre, textarea').last()).toContainText('"offline": true');

      // Command Center marks network-dependent actions unavailable while offline
      await page.keyboard.press('Control+k');
      const palette = page.getByTestId('n1-command-center');
      await expect(palette).toBeVisible();
      await palette.locator('input').fill('Create Drop');
      await expect(palette).toContainText(/Offline mode/i);
      await page.keyboard.press('Escape');
    } finally {
      allowOfflineConsoleNoise = false;
      await context.setOffline(false);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('opt-in session recovery restores workspace tabs, strips secrets, and Start Fresh clears cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Enable opt-in private draft persistence on /privacy
    await page.goto('/privacy', { waitUntil: 'networkidle' });
    const draftToggle = page.getByTestId('recovery-toggle-drafts');
    await draftToggle.check();
    await expect(draftToggle).toBeChecked();

    // Open /workspace, launch JSON Formatter, persist snapshot
    await page.goto('/workspace', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /JSON Formatter/i }).first().click();
    await expect(page.getByRole('tab', { name: /JSON Formatter/i })).toBeVisible();

    // Wait for debounced recovery write
    await page.waitForTimeout(900);

    // Reload cleanly and verify Restore Session works
    await page.reload({ waitUntil: 'networkidle' });
    const recoveryCard = page.getByTestId('workspace-recovery-card');
    await expect(recoveryCard).toBeVisible({ timeout: 10000 });
    await page.getByTestId('workspace-restore-session-btn').click();
    await expect(page.getByRole('tab', { name: /JSON Formatter/i })).toBeVisible();

    // Verify stored snapshot never writes auth/password fields
    const idbPayload = await page.evaluate(async () => {
      return await new Promise<string | null>(resolveDb => {
        const req = indexedDB.open('n1_session_recovery_v1', 1);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('snapshots', 'readonly');
          const getReq = tx.objectStore('snapshots').get('latest');
          getReq.onsuccess = () => resolveDb(String(getReq.result ?? ''));
          getReq.onerror = () => resolveDb(null);
        };
        req.onerror = () => resolveDb(null);
      });
    });
    expect(idbPayload).toBeTruthy();
    expect(idbPayload).not.toMatch(/"password"|"passphrase"|"authHeader"/i);

    // Reload and choose Start Fresh to clear recovery snapshot
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('workspace-recovery-card')).toBeVisible();
    await page.getByTestId('workspace-start-fresh-btn').click();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('workspace-recovery-card')).toHaveCount(0);
  });

  test('Privacy Center mobile responsive layout (390x844) and granular bucket clearing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/privacy', { waitUntil: 'networkidle' });

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 1;
    });
    expect(overflow).toBe(false);

    // Trigger granular removal of offline packs bucket cleanly
    await page.getByTestId('privacy-clear-offline-packs').click();
    await page.getByTestId('privacy-confirm-clear-offline-packs').click();
    await expect(page.getByTestId('privacy-bucket-offline-packs')).toContainText('0 B');

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'privacy-mobile.png'),
      fullPage: false,
    });
  });
});
