import { expect, test } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

test.describe('Phase 27 — Mobile Controls, Search, Tools Layout & Safe Session Recovery', () => {
  test('1. Deliberately closing duplicated Workspace tabs never resurrects them as a 1-tab crash recovery', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/workspace`, { waitUntil: 'domcontentloaded' });

    // Open URL Encoder inside workspace via launcher modal on mobile
    await page.getByRole('button', { name: /\+ Open First Tool/i }).click();
    const launcher = page.getByTestId('workspace-tool-launcher');
    await expect(launcher).toBeVisible();
    await launcher.getByLabel('Search registered tools').fill('URL Encoder');
    await launcher.getByRole('button', { name: /URL Encoder/i }).first().click();
    await expect(page.getByRole('button', { name: /Open workspace tab switcher/i })).toContainText(
      'Tabs (1)'
    );

    // Open mobile switcher, duplicate URL Encoder, verify 2 tabs, wait for debounce persist
    await page.getByRole('button', { name: /Open workspace tab switcher/i }).click();
    const switcher = page.getByTestId('mobile-workspace-switcher');
    await expect(switcher).toBeVisible();
    await switcher.getByRole('button', { name: /Duplicate URL Encoder/i }).first().click();
    await expect(switcher.getByText('Open Tabs (2)')).toBeVisible();
    await page.waitForTimeout(750);

    // Deliberately close BOTH tabs
    await switcher.getByRole('button', { name: /Close URL Encoder/i }).first().click();
    await expect(switcher.getByText('Open Tabs (1)')).toBeVisible();
    await switcher.getByRole('button', { name: /Close URL Encoder/i }).first().click();
    await expect(page.getByRole('button', { name: /Open workspace tab switcher/i })).toContainText(
      'Tabs (0)'
    );

    await page.waitForTimeout(300);
    await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('global-recovery-banner')).toHaveCount(0);
  });

  test('2. Non-blocking recovery banner, Later snooze preserving snapshot, Open Drop hit target, & mobile search filter height', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/workspace`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /JSON Formatter/i }).first().click();
    await expect(page.getByRole('button', { name: /Open workspace tab switcher/i })).toContainText(
      'Tabs (1)'
    );
    await page.waitForTimeout(800);

    // Simulate clean reload / navigation to Home while snapshot exists
    await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });

    const banner = page.getByTestId('global-recovery-banner');
    await expect(banner).toBeVisible({ timeout: 10000 });

    // Verify banner is in flow ABOVE Drop Code input & Open Drop button and never covers Open Drop
    const openBtn = page.getByRole('button', { name: /Open Drop/i });
    await expect(openBtn).toBeVisible();
    const bannerBox = await banner.boundingBox();
    const openBox = await openBtn.boundingBox();
    expect(bannerBox).toBeTruthy();
    expect(openBox).toBeTruthy();
    expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(openBox!.y + 2);

    // Verify Open Drop center click works & validates synthetic invalid code cleanly
    const codeInput = page.getByLabel('Enter 6-character Drop Code');
    await codeInput.fill('AB');
    await openBtn.click();
    await expect(page.getByText(/Code must be exactly 6 alphanumeric characters/i)).toBeVisible();

    // Open Global Search via keyboard shortcut and verify filter strip height + focus isolation + Escape restore
    const searchBtn = page.getByRole('button', { name: /Search/i }).first();
    await searchBtn.focus();
    await page.keyboard.press('Control+k');
    const cmdCenter = page.getByTestId('n1-command-center');
    await expect(cmdCenter).toBeVisible();

    const stripBox = await page.getByTestId('command-center-filter-strip').boundingBox();
    expect(stripBox).toBeTruthy();
    expect(stripBox!.height).toBeGreaterThanOrEqual(44);

    // Recovery banner container is inert while search dialog is open
    const isInert = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="global-recovery-banner"]');
      return Boolean(b?.closest('[inert]') || b?.closest('[aria-hidden="true"]'));
    });
    expect(isInert).toBe(true);

    // Press Escape to close search
    await page.keyboard.press('Escape');
    await expect(cmdCenter).toHaveCount(0);

    // Click Later -> hides reminder WITHOUT deleting snapshot in IndexedDB
    await page.getByTestId('global-recovery-later-btn').click();
    await expect(banner).toHaveCount(0);

    const snapshotStillExists = await page.evaluate(
      () =>
        new Promise<boolean>(resolve => {
          const req = indexedDB.open('n1_session_recovery_v1', 1);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('snapshots', 'readonly');
            const getReq = tx.objectStore('snapshots').get('latest');
            getReq.onsuccess = () => resolve(Boolean(getReq.result));
            getReq.onerror = () => resolve(false);
          };
          req.onerror = () => resolve(false);
        })
    );
    expect(snapshotStillExists).toBe(true);
  });

  test('3. /tools wraps cleanly at 1024x768 with expanded sidebar and keeps Grid/List & titles unclipped across widths', async ({
    page,
  }) => {
    // Seed sidebar expanded preference explicitly before loading /tools
    await page.addInitScript(() => {
      window.localStorage.setItem('n1_desktop_sidebar_collapsed_v1', 'false');
    });

    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1366, height: 768 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(`${WEB_URL}/tools`, { waitUntil: 'domcontentloaded' });

      const heading = page.getByRole('heading', { level: 1, name: /^All tools$/i });
      const gridBtn = page.getByRole('button', { name: 'Grid', exact: true });
      const listBtn = page.getByRole('button', { name: 'List', exact: true });
      await expect(heading).toBeVisible();
      await expect(gridBtn).toBeVisible();
      await expect(listBtn).toBeVisible();

      const metrics = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }));
      expect(metrics.scrollW).toBeLessThanOrEqual(metrics.innerW + 1);

      const headingBox = await heading.boundingBox();
      const titleContainerBox = await heading.locator('..').locator('..').boundingBox();
      const gridBox = await gridBtn.boundingBox();
      const listBox = await listBtn.boundingBox();
      expect(headingBox!.width).toBeGreaterThan(40);
      expect(titleContainerBox!.width).toBeGreaterThanOrEqual(240);
      expect(gridBox!.x + gridBox!.width).toBeLessThanOrEqual(vp.width + 1);
      expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(vp.width + 1);
    }

    // Verify interactive List/Grid toggle works at 1024x768 with expanded sidebar
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByTestId('tools-catalog-list')).toHaveAttribute('data-view-mode', 'list');
    await page.getByRole('button', { name: 'Grid', exact: true }).click();
    await expect(page.getByTestId('tools-catalog-list')).toHaveAttribute('data-view-mode', 'grid');
  });
});
