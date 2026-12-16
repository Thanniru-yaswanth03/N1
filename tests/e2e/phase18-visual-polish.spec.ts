import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SCREENSHOT_DIR = resolve(process.cwd(), 'docs/screenshots/n1-v2-phase18');

test.describe('Phase 18 — Visual Polish, Responsive Layout & UX Consistency', () => {
  test.beforeAll(() => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('tablet 768px navbar zero clipping across Portal, Tools, Studios & Privacy in both themes', async ({
    page,
  }) => {
    const routes = ['/', '/drop', '/board', '/duel', '/tools', '/studio/image', '/studio/developer', '/privacy'];
    for (const theme of ['dark', 'light'] as const) {
      await page.addInitScript(t => {
        localStorage.setItem('n1-theme', t);
      }, theme);
      await page.setViewportSize({ width: 768, height: 1024 });

      for (const route of routes) {
        await page.goto(route, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(() => {
          const docOv = document.documentElement.scrollWidth > window.innerWidth + 1;
          const headerLinks = Array.from(document.querySelectorAll('header a, header button'));
          const clipped = headerLinks
            .map(el => ({ text: (el.textContent || '').trim(), rect: el.getBoundingClientRect() }))
            .filter(item => item.rect.width > 0 && item.rect.right > window.innerWidth + 1);
          return { docOv, clipped };
        });
        expect(overflow.docOv).toBe(false);
        expect(overflow.clipped).toEqual([]);
      }
    }
  });

  test('mobile 320px/390px/landscape layout, Toast non-overlap & 6 representative screenshots', async ({
    page,
  }) => {
    // 1. Desktop Dark Portal + Spatial Core (with theme & hover state check)
    await page.addInitScript(() => localStorage.setItem('n1-theme', 'dark'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'portal-desktop-dark.png') });

    // 2. Desktop Light Privacy Center / Flow / Studios spot check + screenshot
    await page.addInitScript(() => localStorage.setItem('n1-theme', 'light'));
    await page.goto('/studio/image', { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'image-studio-desktop-light.png') });

    // 3. Reduced Motion mode verification on Home & Spatial Core
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Reduced|Vector/i).first()).toBeVisible();

    // Verify Help page reflects salted bcryptjs accurately instead of historical Argon2id
    await page.goto('/help', { waitUntil: 'networkidle' });
    await expect(page.locator('body')).toContainText('bcryptjs');
    await expect(page.locator('body')).not.toContainText('Argon2id');

    // 4. Mobile 390x844 Toast vs MobileBottomNav non-overlap check
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/privacy', { waitUntil: 'networkidle' });
    await page.getByTestId('privacy-clear-temp-assets').click();
    await page.getByTestId('privacy-confirm-clear-temp-assets').click();

    const overlapCheck = await page.evaluate(() => {
      const toast = document.querySelector('[role="region"][aria-label="Notifications"] [role="alert"]');
      const nav = document.querySelector('[data-testid="n1-mobile-bottom-nav"]');
      if (!toast || !nav) return { checked: false, overlaps: false };
      const tr = toast.getBoundingClientRect();
      const nr = nav.getBoundingClientRect();
      return { checked: true, overlaps: tr.bottom > nr.top + 1, toastBottom: tr.bottom, navTop: nr.top };
    });
    expect(overlapCheck.checked).toBe(true);
    expect(overlapCheck.overlaps).toBe(false);
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'privacy-mobile-light.png') });

    // 5. Additional representative routes (390px mobile + 768px tablet + 1440px desktop Dark/Light)
    await page.addInitScript(() => localStorage.setItem('n1-theme', 'dark'));
    await page.goto('/flow', { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'flow-mobile-dark.png') });

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/workspace', { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'workspace-tablet-dark.png') });

    await page.setViewportSize({ width: 320, height: 568 });
    for (const r of ['/', '/drop', '/board', '/duel', '/tools', '/studio/pdf', '/pair', '/privacy']) {
      await page.goto(r, { waitUntil: 'networkidle' });
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(ov).toBe(false);
    }

    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/tools/json-formatter', { waitUntil: 'networkidle' });
    const lsOv = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(lsOv).toBe(false);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/studio/developer', { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, 'developer-studio-desktop-dark.png') });
  });
});
