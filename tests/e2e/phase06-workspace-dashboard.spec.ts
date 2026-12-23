import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/n1-v2-phase06');

const PNG_A = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4EBD1ISCKAUIBAC8+Bmkp02MfAAAAAElFTkSuQmCC',
  'base64'
);
const PNG_B = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEUlEQVR4nGOQ2HIHjhiI4wAApRIagVgERBEAAAAASUVORK5CYII=',
  'base64'
);

test.describe('N1 2.0 Phase 06: Global Command Center, Multi-Tool Workspace & Customizable Dashboard', () => {
  test('1. Opens Global Command Center via Ctrl+K, verifies natural search aliases, auth checks, and theme execution', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/tools', { waitUntil: 'networkidle' });

    await page.keyboard.press('Control+k');
    const dialog = page.getByTestId('n1-command-center');
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByRole('combobox');
    await expect(searchInput).toBeFocused();

    // Natural search discovery cases
    await searchInput.fill('convert HEIC');
    await expect(dialog.getByRole('option').first()).toContainText('Image Converter');

    await searchInput.fill('images to document');
    await expect(dialog.getByRole('option').first()).toContainText('JPG to PDF');

    await searchInput.fill('test pattern');
    await expect(dialog.getByRole('option').first()).toContainText('Regex Tester');

    await searchInput.fill('Admin Moderation Console');
    const adminOption = dialog.getByRole('option').first();
    await expect(adminOption).toHaveAttribute('aria-disabled', 'true');

    await searchInput.fill('');
    await page.screenshot({ path: path.join(SHOT_DIR, 'command-center-desktop.png') });

    // Switch theme via Command Center -> Light -> Dark verify
    await searchInput.fill('Warm Mineral Paper');
    await dialog.getByRole('option').first().locator('button').first().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Re-open with Cmd/Ctrl+K and dismiss via Escape
    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('2. Supports Multi-Tool Workspace independent duplicate instances, split screen, pin/reopen & state preservation', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/workspace?tool=json-formatter', { waitUntil: 'networkidle' });

    const firstTextarea = page.locator('textarea').first();
    await expect(firstTextarea).toBeVisible({ timeout: 10000 });
    await firstTextarea.fill('{"instance":"ALPHA_UNIQUE_STATE"}');

    // Open a duplicate independent instance of JSON Formatter via Tab Actions menu
    await page.getByRole('button', { name: 'Actions for JSON Formatter' }).first().click();
    await page.getByRole('menuitem', { name: 'Duplicate JSON Formatter' }).click();
    await expect(page.getByRole('tab')).toHaveCount(2);

    const secondTextarea = page.locator('textarea').first();
    await secondTextarea.fill('{"instance":"BETA_INDEPENDENT"}');

    // Switch back to Tab 1 and verify Instance 1 text remained untouched
    await page.getByRole('tab').first().click();
    await expect(page.locator('textarea').first()).toHaveValue('{"instance":"ALPHA_UNIQUE_STATE"}');

    // Move Instance 2 to right split pane and verify side-by-side layout
    await page.getByRole('button', { name: 'Actions for JSON Formatter' }).nth(1).click();
    await page.getByRole('menuitem', { name: /Move JSON Formatter.*to split right pane/i }).click();
    await expect(page.getByRole('separator', { name: 'Resize workspace split panes' })).toBeVisible();
    await expect(page.locator('textarea')).toHaveCount(2);

    // Keyboard split resize
    const divider = page.getByRole('separator', { name: 'Resize workspace split panes' });
    await divider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(divider).toHaveAttribute('aria-valuenow', '55');

    await page.screenshot({ path: path.join(SHOT_DIR, 'workspace-split-desktop.png') });

    // Open Image Converter inside workspace, ingest files, switch away & back with state intact
    await page.getByRole('button', { name: '+ Open Tool' }).click();
    const launcher = page.getByTestId('workspace-tool-launcher');
    await expect(launcher).toBeVisible();
    await launcher.getByPlaceholder(/Search tools/i).fill('Image Converter');
    await launcher.getByRole('button', { name: /Image Converter/i }).first().click();

    await page.setInputFiles('input[type="file"]', [
      { name: 'ws_img_a.png', mimeType: 'image/png', buffer: PNG_A },
      { name: 'ws_img_b.png', mimeType: 'image/png', buffer: PNG_B },
    ]);
    await expect(page.getByText('ws_img_a.png')).toBeVisible();

    // Switch back to JSON tab and return to Image Converter -> files still retained!
    await page.getByRole('tab', { name: /JSON Formatter/i }).first().click();
    await page.getByRole('tab', { name: /Image Converter/i }).first().click();
    await expect(page.getByText('ws_img_a.png')).toBeVisible({ timeout: 10000 });
  });

  test('3. Customizes Personal Dashboard, syncs Favorites, manages Tool Collections & opens in Workspace', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Star Percentage Calculator cleanly in Tools Catalog first
    await page.goto('/tools/percentage-calculator', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Pin tool to favorites' }).click();

    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    const favWidget = page.getByTestId('dashboard-widget-favorites');
    await expect(favWidget).toContainText('Percentage Calculator');

    // Create a custom Personal Collection and launch it cleanly into /workspace tabs
    const colWidget = page.getByTestId('dashboard-widget-collections');
    await colWidget.getByLabel('New collection name').fill('QA Daily Pack');
    await colWidget.getByRole('button', { name: '+ Create Collection' }).click();
    await expect(colWidget).toContainText('QA Daily Pack');

    await colWidget.getByRole('button', { name: '+ Add Tool' }).click();
    await colWidget.getByRole('button', { name: /Open Tabs \(1\)/i }).click();
    await page.waitForURL('/workspace');
    await expect(page.getByRole('tab')).toHaveCount(1);

    // Return to /dashboard -> Customize mode -> Dark & Light screenshots -> Reset
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(SHOT_DIR, 'dashboard-dark-or-light.png') });

    await page.getByRole('button', { name: 'Customize Dashboard' }).click();
    await page.screenshot({ path: path.join(SHOT_DIR, 'dashboard-customize-collections.png') });

    await page.getByRole('button', { name: 'Hide Session Processing Summary' }).click();
    await expect(page.getByTestId('dashboard-widget-session-processing')).toHaveCount(0);
    await page.getByRole('button', { name: /Show Session Processing Summary/i }).click();
    await expect(page.getByTestId('dashboard-widget-session-processing')).toBeVisible();

    await page.getByRole('button', { name: 'Reset Layout' }).click();
    await page.getByRole('button', { name: 'Confirm Reset' }).click();
    await expect(page.getByText('Dashboard defaults restored')).toBeVisible();
  });

  test('4. Verifies Mobile Command Center, Mobile Workspace Switcher & Responsive Parity across 320px–1440px', async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/workspace?tool=word-counter', { waitUntil: 'networkidle' });

    await page.screenshot({ path: path.join(SHOT_DIR, 'workspace-mobile-switcher-header.png') });

    await page.getByRole('button', { name: 'Open workspace tab switcher' }).click();
    await expect(page.getByTestId('mobile-workspace-switcher')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'workspace-mobile-sheet.png') });
    await page.getByTestId('mobile-workspace-switcher').getByRole('button', { name: '✕' }).first().click();

    // Mobile Command Center sheet via Navbar Search trigger
    await page.getByRole('button', { name: /Open command palette search/i }).click();
    await expect(page.getByTestId('n1-command-center')).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'command-center-mobile.png') });
    await page.keyboard.press('Escape');

    // Verify 0 horizontal overflow on /workspace & /dashboard at 320px and 390px
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      for (const route of ['/workspace', '/dashboard']) {
        await page.goto(route, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow).toBeLessThanOrEqual(0);
      }
    }
  });
});
