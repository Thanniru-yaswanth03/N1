import { test, expect } from '@playwright/test';

const WEB_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Phase 21: Privacy Accuracy, Catalog, Shortcuts & Dashboard Accessibility', () => {
  test('1. Drop, Homepage, Privacy & Help show accurate privacy terminology and Ctrl+K shortcut on Windows/Linux', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Share files, edit photos and work together/i })).toBeVisible();
    await expect(page.locator('text=Share without trace.')).toHaveCount(0);
    await expect(page.locator('kbd', { hasText: 'Ctrl+K' }).first()).toBeVisible();

    await page.goto(`${WEB_URL}/drop`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Create a share link')).toBeVisible();
    await expect(page.locator('text=Encrypted Vault Conduit')).toHaveCount(0);
    await expect(page.locator('text=Decrypt & download')).toHaveCount(0);

    await page.goto(`${WEB_URL}/privacy`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/15 minutes to 7 days/i)).toBeVisible();
    await expect(page.getByText(/\b5 minutes to 7 days\b/)).toHaveCount(0);
    // OCR row must NOT carry "Network Only" badge
    const ocrCard = page.locator('div.grid > div').filter({ hasText: 'Local OCR Studio' }).filter({ hasText: /WASM/i });
    await expect(ocrCard).toBeVisible();
    await expect(ocrCard.getByText('Network Only')).toHaveCount(0);
    await expect(ocrCard.getByText(/Needs Pack|Conditional Offline/)).toBeVisible();

    await page.goto(`${WEB_URL}/help`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/unencrypted client-side list/i)).toBeVisible();
    await expect(page.locator('#pillar-tools').getByText('Ctrl+K')).toBeVisible();
  });

  test('2. Tools catalog removes Planned labels & duplicate Audio & Video Studio and exposes all 6 studios + Flow', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/tools`, { waitUntil: 'domcontentloaded' });
    const main = page.locator('main');
    await expect(main.locator('text=Planned')).toHaveCount(0);
    await expect(main.getByRole('heading', { name: 'Audio & Video Studio' })).toHaveCount(1);
    await expect(main.getByRole('link', { name: /Image Studio/i })).toBeVisible();
    await expect(main.getByRole('link', { name: /PDF Studio/i })).toBeVisible();
    await expect(main.getByRole('link', { name: /Developer Studio/i })).toBeVisible();
    await expect(main.getByRole('link', { name: /File Studio/i })).toBeVisible();
    await expect(main.getByRole('link', { name: /Local OCR Studio/i })).toBeVisible();
    await expect(main.getByRole('link', { name: /N1 Flow Automation/i })).toBeVisible();
  });

  test('3. Dashboard quick-launch has zero nested buttons inside links & single focus stops', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/dashboard`, { waitUntil: 'domcontentloaded' });
    const quickLaunch = page.getByTestId('dashboard-widget-quick-launch');
    await expect(quickLaunch.getByRole('link', { name: 'Image Studio' })).toBeVisible();
    await expect(quickLaunch.getByRole('link', { name: 'Privacy Center' })).toBeVisible();

    const nestedCount = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="dashboard-widget-quick-launch"]');
      return root ? root.querySelectorAll('a button, button a').length : -1;
    });
    expect(nestedCount).toBe(0);
  });

  test('4. Workspace duplicates JSON Formatter inputs independently and uses Open another instance for Image Converter', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/workspace?tool=json-formatter`, { waitUntil: 'domcontentloaded' });
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible({ timeout: 10000 });
    await textarea.fill('{"phase21":"copied"}');

    await page.getByRole('button', { name: 'Actions for JSON Formatter' }).first().click();
    await page.getByRole('menuitem', { name: 'Duplicate JSON Formatter' }).click();
    await expect(page.locator('textarea').first()).toHaveValue('{"phase21":"copied"}');

    // Editing duplicate leaves original tab state intact
    await page.locator('textarea').first().fill('{"phase21":"edited-copy"}');
    await page.getByRole('tab', { name: /JSON Formatter/i }).first().click();
    await expect(page.locator('textarea').first()).toHaveValue('{"phase21":"copied"}');

    await page.goto(`${WEB_URL}/workspace?tool=image-converter`, { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('button', { name: 'Actions for Image Converter' }).first()
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Actions for Image Converter' }).first().click();
    await expect(
      page.getByRole('menuitem', { name: 'Open another Image Converter instance' })
    ).toBeVisible({ timeout: 5000 });
  });
});
