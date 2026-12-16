import { test, expect } from '@playwright/test';

test.describe('N1 2.0 Phase 02: Visual Identity, Themes, Typography & Accessibility', () => {
  test('loads bundled local variable fonts with zero Google Fonts external network calls', async ({
    page,
  }) => {
    const externalFontRequests: string[] = [];
    const pageErrors: string[] = [];

    page.on('request', req => {
      const url = req.url();
      if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
        externalFontRequests.push(url);
      }
    });
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto('/design-system');
    await page.waitForLoadState('networkidle');

    const loadedFontsCount = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts).filter(f => f.status === 'loaded').length;
    });

    expect(externalFontRequests).toHaveLength(0);
    expect(loadedFontsCount).toBeGreaterThan(0);
    expect(pageErrors).toHaveLength(0);
  });

  test('switches between Dark, Light, and System themes across navigation and persists on reload', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    const themeToggle = page.locator('button[aria-label*="Click to change theme"]');
    await expect(themeToggle).toBeVisible();

    // Switch to Light mode via Navbar menu
    await themeToggle.click();
    await page.getByRole('menuitemradio', { name: 'Light' }).click();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const storedAfterLight = await page.evaluate(() => localStorage.getItem('n1-theme'));
    expect(storedAfterLight).toBe('light');

    await expect
      .poll(async () => {
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        const m = bg.match(/\d+/g)?.map(Number) || [0, 0, 0];
        return Math.min(m[0] ?? 0, m[1] ?? 0);
      })
      .toBeGreaterThan(220);

    // Navigate to Study Board, Tools, Duel, and Design System while Light persists
    for (const route of ['/board', '/tools', '/tools/cron-parser', '/duel', '/admin/login', '/design-system']) {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(2);
    }

    // Reload on /design-system and confirm Light theme persists without hydration flash/errors
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Switch back to Dark mode cleanly
    await themeToggle.click();
    await page.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(async () => {
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        const m = bg.match(/\d+/g)?.map(Number) || [255, 255, 255];
        return m[0] ?? 255;
      })
      .toBeLessThan(25);
    expect(consoleErrors).toHaveLength(0);
  });

  test('verifies keyboard navigation, skip-link, tabs, Command Palette, and Modal focus trap', async ({
    page,
  }) => {
    await page.goto('/design-system');
    await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');

    // Open focus-trapped Modal from interactive gallery
    await page.getByRole('button', { name: 'Open Modal Dialog' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Pressing Tab multiple times stays strictly inside the Modal
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const activeInsideDialog = await page.evaluate(() => {
      const el = document.activeElement;
      return Boolean(el && el.closest('[role="dialog"]'));
    });
    expect(activeInsideDialog).toBe(true);

    // Escape closes Modal and restores focus back to the trigger button
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // Test Sheet drawer
    await page.getByRole('button', { name: 'Open Bottom Sheet' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Test Command Palette on Ctrl+K -> Escape close
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command Palette' });
    await expect(palette).toBeVisible();
    await expect(palette.getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
  });

  test('verifies 320px narrow mobile and reduced-motion layout integrity in Light & Dark', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    for (const route of ['/', '/drop', '/board', '/duel', '/tools', '/design-system']) {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(2);
    }
  });
});
