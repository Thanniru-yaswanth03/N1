import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const WEB = 'http://localhost:3000';
const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase40');

test.describe('Phase 40 — Real Local Multi-Client Integration Tests', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
  });

  test('1. Study Board: H, H2 (same profile), S (isolated), roles, lock, template guard, landscape hit-test & kick', async ({
    browser,
  }) => {
    const hostContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const studentContext = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const hPage = await hostContext.newPage();
    await hPage.goto(`${WEB}/board`, { waitUntil: 'domcontentloaded' });
    await hPage.locator('#board-title-input').fill('Phase 40 Integration Board');
    await hPage.getByRole('button', { name: '1 hour' }).click();
    await hPage.getByRole('button', { name: /Create Shared Board/i }).click();
    await hPage.waitForURL(/\/board\/[A-Z0-9]{6}/, { timeout: 15000 });

    const roomUrl = new URL(hPage.url());
    const code = roomUrl.pathname.split('/').pop()!;
    const guestUrl = `${WEB}/board/${code}`;

    // Wait for WebSocket connected
    await expect(hPage.getByRole('button', { name: /People: 1 connected/i })).toBeVisible({ timeout: 15000 });

    // H2 opens the ordinary invite URL in the SAME browser context (shared creatorToken)
    const h2Page = await hostContext.newPage();
    await h2Page.goto(guestUrl, { waitUntil: 'domcontentloaded' });
    await expect(hPage.getByRole('button', { name: /People: 2 connected/i })).toBeVisible({ timeout: 15000 });

    // H checks People modal: H2 must be under Host as "Your other tab" with NO Revoke/Remove buttons
    await hPage.getByRole('button', { name: /People: 2 connected/i }).click();
    const dialog = hPage.getByRole('dialog');
    await expect(dialog.getByText(/Your other tab|Host on another device/i)).toBeVisible();
    await expect(dialog.getByText(/Protected host session/i)).toBeVisible();
    await expect(dialog.getByText(/Promoted Co-Host/i)).toHaveCount(0);
    await expect(dialog.getByText(/No students yet\./i)).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Remove$/i })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /Remove co-host role/i })).toHaveCount(0);
    await hPage.screenshot({ path: path.join(SHOT_DIR, 'board-roles-h-h2.png') });
    await dialog.getByRole('button', { name: 'Done' }).click();

    // S joins from an ISOLATED browser context
    const sPage = await studentContext.newPage();
    await sPage.goto(guestUrl, { waitUntil: 'domcontentloaded' });
    await expect(hPage.getByRole('button', { name: /People: 3 connected/i })).toBeVisible({ timeout: 15000 });

    // H promotes S -> revokes S
    await hPage.getByRole('button', { name: /People: 3 connected/i }).click();
    await dialog.getByRole('button', { name: 'Make co-host' }).first().click();
    await expect(dialog.getByRole('button', { name: 'Remove co-host role' }).first()).toBeVisible({ timeout: 8000 });
    await dialog.getByRole('button', { name: 'Remove co-host role' }).first().click();
    await expect(dialog.getByRole('button', { name: 'Make co-host' }).first()).toBeVisible({ timeout: 8000 });
    await dialog.getByRole('button', { name: 'Done' }).click();

    // H locks board editing -> S sees "Only hosts can edit" and NO Clear / Template buttons
    await hPage.getByRole('button', { name: /Host/i }).first().click();
    await hPage.getByRole('button', { name: /Let participants draw and edit/i }).click();
    await expect(sPage.getByText('Only hosts can edit')).toBeVisible({ timeout: 8000 });
    await sPage.getByRole('button', { name: /More actions/i }).click();
    await expect(sPage.getByRole('button', { name: /Clear board for everyone/i })).toHaveCount(0);
    await expect(sPage.getByText('Templates', { exact: true })).toHaveCount(0);
    await sPage.getByRole('button', { name: /Close board actions menu/i }).click();
    await hPage.keyboard.press('Escape');

    // Landscape 844x390 Host menu hit-testing
    await hPage.setViewportSize({ width: 844, height: 390 });
    await hPage.getByRole('button', { name: /Host/i }).first().click();
    const clearRow = hPage.getByRole('button', { name: /Clear board for everyone/i });
    await clearRow.scrollIntoViewIfNeeded();
    const box = await clearRow.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(392);
    const hitMatches = await hPage.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el && el.closest('button')?.textContent?.includes('Clear board for everyone'));
      },
      { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
    );
    expect(hitMatches).toBe(true);
    await hPage.screenshot({ path: path.join(SHOT_DIR, 'board-landscape-844x390-host-menu.png') });
    await hPage.keyboard.press('Escape');

    // Restore desktop viewport, apply Mind Map, then try Flowchart -> confirmation dialog must guard replacement
    await hPage.setViewportSize({ width: 1366, height: 768 });
    await hPage.getByRole('button', { name: /^Template$/i }).click();
    await hPage.getByRole('button', { name: 'Mind Map' }).click();
    await hPage.waitForTimeout(300);
    await hPage.getByRole('button', { name: /^Template$/i }).click();
    await hPage.getByRole('button', { name: 'Flowchart' }).click();
    await expect(hPage.getByText(/Replace this board with flowchart\?/i)).toBeVisible();
    await hPage.getByRole('button', { name: 'Cancel' }).click();

    // H removes S -> S sees Access Denied even after reload
    await hPage.getByRole('button', { name: /People: 3 connected/i }).click();
    await dialog.getByRole('button', { name: /^Remove$/i }).first().click();
    await expect(dialog.getByText(/from this board\?/i)).toBeVisible();
    await dialog.getByRole('alertdialog').getByRole('button', { name: /^Remove$/i }).click();
    await expect(sPage.getByRole('heading', { name: /Access Denied/i })).toBeVisible({ timeout: 10000 });
    await sPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(sPage.getByRole('heading', { name: /Access Denied/i })).toBeVisible({ timeout: 10000 });
    await expect(hPage.getByRole('button', { name: /People: 2 connected/i })).toBeVisible({ timeout: 10000 });

    await hostContext.close();
    await studentContext.close();
  });

  test('2. Flow zero-input guard blocks photo workflow cleanly in UI', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB}/flow?template=tpl-apple-photo-optimizer`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Steps connected · Add files/i)).toBeVisible();
    await expect(page.getByText(/Choose at least one photo to start\./i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run Workflow' })).toBeDisabled();
    await page.screenshot({ path: path.join(SHOT_DIR, 'flow-zero-input-guard.png') });
  });

  test('3. Drop single-opening passphrase limit against real local API', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB}/drop`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: /Text/i }).first().click();
    await page.locator('textarea').first().fill('Phase 40 secret smoke note');

    // Enable password protection
    await page.locator('label[for="password-toggle"]').click();
    await page.locator('#drop-password-input').fill('TestPass123!');

    // Enable Delete after one opening
    await page.locator('label[for="burn-toggle"]').click();
    await expect(page.locator('[data-testid="drop-rule-summary"]')).toContainText(/opened once/i);

    await page.getByRole('button', { name: 'Create Text Drop' }).click();
    await page.waitForURL(/\/drop\/success\/[A-Z0-9]{6}/, { timeout: 15000 });
    const code = page.url().split('/').pop()!;

    // Wrong password attempt does NOT consume view
    await page.goto(`${WEB}/d/${code}`, { waitUntil: 'domcontentloaded' });
    const unlockInput = page.locator('input[type="password"]');
    await expect(unlockInput).toBeVisible({ timeout: 10000 });
    await unlockInput.fill('WrongPass!');
    await page.getByRole('button', { name: /Unlock/i }).click();
    await expect(page.getByText(/incorrect|invalid|wrong/i).first()).toBeVisible({ timeout: 8000 });

    await unlockInput.fill('TestPass123!');
    await page.getByRole('button', { name: /Unlock/i }).click();
    await expect(page.getByText('Phase 40 secret smoke note')).toBeVisible({ timeout: 10000 });

    // Second opening / reload must NOT show the text again
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Phase 40 secret smoke note')).toHaveCount(0);
    await expect(page.getByText(/burned|expired|limit|unavailable|no longer/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('4. Home & Tools Phase 40 visual snapshots', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(WEB, { waitUntil: 'domcontentloaded' });
    await page.screenshot({ path: path.join(SHOT_DIR, 'home-desktop-1440.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB}/tools`, { waitUntil: 'domcontentloaded' });
    await page.screenshot({ path: path.join(SHOT_DIR, 'tools-mobile-390.png') });
  });
});
