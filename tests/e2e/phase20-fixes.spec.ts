import { test, expect } from '@playwright/test';

const WEB_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Phase 20 Functional Fixes E2E', () => {
  test('1. Drop enforces max_views=1 across passphrase unlock, refresh, and re-unlock attempts', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/drop`, { waitUntil: 'domcontentloaded' });
    await page.locator('button', { hasText: 'Text Drop' }).click();
    await page.locator('#text-drop-content').fill('Passphrase One-Opening Top Secret');
    await page.locator('label[for="password-toggle"]').click();
    await page.locator('#drop-password-input').fill('MySecretPass#20');
    await page.locator('#view-limit-select').selectOption('1');

    await page.locator('button[type="submit"]', { hasText: 'Create Text Drop' }).click();
    await page.waitForURL(/\/drop\/success\/[A-Z0-9]{6}/, { timeout: 15000 });
    const dropCode = page.url().match(/\/drop\/success\/([A-Z0-9]{6})/)![1];

    // Open in recipient flow
    await page.goto(`${WEB_URL}/d/${dropCode}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#passphrase-input')).toBeVisible({ timeout: 10000 });

    // Wrong password does NOT consume the single view
    await page.locator('#passphrase-input').fill('WrongPass#00');
    await page.getByRole('button', { name: /Unlock Drop Content/i }).click();
    await expect(page.getByText(/incorrect/i)).toBeVisible({ timeout: 8000 });

    // Correct password unlocks once and shows Views: 1 / 1
    await page.locator('#passphrase-input').fill('MySecretPass#20');
    await page.getByRole('button', { name: /Unlock Drop Content/i }).click();
    await expect(page.getByText('Passphrase One-Opening Top Secret')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Views: 1 / 1')).toBeVisible();

    // Refreshing must lock immediately with View Limit Reached (no passphrase bypass)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'View Limit Reached' })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.locator('text=Passphrase One-Opening Top Secret')).toHaveCount(0);
    await expect(page.locator('#passphrase-input')).toHaveCount(0);
  });

  test('2. SQLite Studio reruns starter script idempotently and clears stale results on failure', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/studio/developer?mode=sqlite`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'tools_catalog' })).toBeVisible({ timeout: 15000 });

    // Insert a custom user row, then rerun default starter SQL — must succeed without UNIQUE constraint failure
    await page
      .getByLabel('SQLite Query Editor')
      .fill(
        `INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('custom-user-tool', 'custom', 1, 5.5);`
      );
    await page.getByRole('button', { name: 'Run Query' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveCount(0);

    // Reload default starter SQL by typing the sample idempotent script and running twice
    await page.getByLabel('SQLite Query Editor').fill(
      `CREATE TABLE IF NOT EXISTS tools_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  offline_ready INTEGER NOT NULL DEFAULT 1,
  avg_latency_ms REAL NOT NULL
);

INSERT OR IGNORE INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES
  ('json-formatter', 'developer', 1, 1.4),
  ('regex-tester', 'developer', 1, 2.8),
  ('pdf-studio', 'document', 1, 98.0),
  ('image-studio', 'media', 1, 145.5),
  ('api-studio', 'network', 0, 220.0);

SELECT id, slug, category, offline_ready, avg_latency_ms
FROM tools_catalog
ORDER BY avg_latency_ms ASC;`
    );
    await page.getByRole('button', { name: 'Run Query' }).click();
    await expect(page.getByRole('cell', { name: 'custom-user-tool' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('cell', { name: 'json-formatter' })).toBeVisible();
    await expect(page.locator('main').getByRole('alert')).toHaveCount(0);

    // Re-run again immediately
    await page.getByRole('button', { name: 'Run Query' }).click();
    await expect(page.getByText('6 row(s)')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('main').getByRole('alert')).toHaveCount(0);

    // Now run an invalid SQL query — error must appear AND stale result table must clear
    await page.getByLabel('SQLite Query Editor').fill('SELECT * FROM missing_nonexistent_table;');
    await page.getByRole('button', { name: 'Run Query' }).click();
    await expect(page.locator('main').getByRole('alert')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Result Set #1')).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'json-formatter' })).toHaveCount(0);
  });

  test('3. Two-player Duel rematch preserves nicknames and starts round 2 without nickname prompt', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await pageA.goto(`${WEB_URL}/duel`, { waitUntil: 'domcontentloaded' });
    await pageA.locator('#duel-nickname-input').fill('HostRematch');
    await pageA.getByRole('button', { name: /Java/i }).first().click();
    await pageA.getByRole('button', { name: '3', exact: true }).click();
    await pageA.getByRole('button', { name: /Create Challenge Room/i }).click();

    await pageA.waitForURL(/\/duel\/[A-Z0-9]{6}/, { timeout: 15000 });
    const room1 = pageA.url().match(/\/duel\/([A-Z0-9]{6})/)![1];

    await pageB.goto(`${WEB_URL}/duel/${room1}`, { waitUntil: 'domcontentloaded' });
    await expect(pageB.getByText('You Have Been Challenged!')).toBeVisible({ timeout: 10000 });
    await pageB.locator('input[placeholder*="CodeSlayer"]').fill('RivalRematch');
    await pageB.getByRole('button', { name: /Accept Challenge/i }).click();

    // Complete all 3 questions via keyboard ('1') on both players cleanly
    for (let q = 1; q <= 3; q++) {
      await expect(pageA.getByText(new RegExp(`Question\\s+${q}\\s*/\\s*3`, 'i'))).toBeVisible({ timeout: 15000 });
      await expect(pageB.getByText(new RegExp(`Question\\s+${q}\\s*/\\s*3`, 'i'))).toBeVisible({ timeout: 15000 });
      await pageA.keyboard.press('1');
      await pageB.keyboard.press('1');
    }

    const rematchBtnA = pageA.getByRole('button', { name: 'Rematch Rival' });
    await expect(rematchBtnA).toBeVisible({ timeout: 10000 });
    await rematchBtnA.click();
    await expect(pageA.getByRole('button', { name: 'Waiting for Rival...' })).toBeVisible({
      timeout: 8000,
    });

    const acceptBtnB = pageB.getByRole('button', { name: 'Accept Rematch Offer!' });
    await expect(acceptBtnB).toBeVisible({ timeout: 10000 });
    await acceptBtnB.click();

    // Both players transition cleanly to a NEW room code WITHOUT returning to nickname entry
    await pageA.waitForURL(url => /\/duel\/[A-Z0-9]{6}/.test(url.href) && !url.href.endsWith(room1), {
      timeout: 15000,
    });
    await pageB.waitForURL(url => /\/duel\/[A-Z0-9]{6}/.test(url.href) && !url.href.endsWith(room1), {
      timeout: 15000,
    });

    await expect(pageA.getByText('You Have Been Challenged!')).toHaveCount(0);
    await expect(pageB.getByText('You Have Been Challenged!')).toHaveCount(0);
    await expect(pageA.getByText(/Question\s+1\s*\/\s*3/i)).toBeVisible({ timeout: 15000 });
    await expect(pageB.getByText(/Question\s+1\s*\/\s*3/i)).toBeVisible({ timeout: 15000 });
    await expect(pageA.getByText('HostRematch').first()).toBeVisible();
    await expect(pageA.getByText('RivalRematch').first()).toBeVisible();
    await expect(pageB.getByText('HostRematch').first()).toBeVisible();
    await expect(pageB.getByText('RivalRematch').first()).toBeVisible();

    await contextA.close();
    await contextB.close();
  });
});
