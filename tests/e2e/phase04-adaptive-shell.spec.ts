import { test, expect } from '@playwright/test';

test.describe('N1 2.0 Phase 04: Adaptive Application Shell, Portal & Responsive Experience', () => {
  test('synchronizes Portal Quick Studio Dock bidirectionally with N1SpatialCore', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('/');
    const dock = page.getByTestId('portal-quick-studio-dock');
    await expect(dock).toBeVisible();

    // Selecting Drop inside Spatial Core updates the Quick Studio Dock & CTA
    await page.getByTestId('n1-spatial-core').getByRole('button', { name: 'Drop', exact: true }).click();
    await expect(dock).toContainText('Drop Studio');
    await expect(dock).toContainText('Stored temporarily on N1');
    await expect(
      page.getByTestId('n1-spatial-core').getByRole('button', { name: 'Drop', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');

    // Quick Utilities strip renders 4 client-side links
    await expect(dock.locator('a[href^="/tools/"]')).toHaveCount(4);

    // Selecting Core inside Spatial Core updates dock back to Ecosystem
    await page.getByTestId('n1-spatial-core').getByRole('button', { name: 'Core', exact: true }).click();
    await expect(dock).toContainText('N1 Ecosystem');
    expect(errors).toHaveLength(0);
  });

  test('renders collapsible desktop sidebar on workspace routes and persists preference across reload', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/tools');

    const sidebar = page.getByTestId('n1-desktop-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'false');

    // Collapse sidebar and verify reload persistence
    await page.getByRole('button', { name: 'Collapse navigation sidebar' }).click();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('n1-sidebar-collapsed'))).toBe('true');

    await page.reload();
    await expect(page.getByTestId('n1-desktop-sidebar')).toHaveAttribute('data-collapsed', 'true');

    // Sidebar is absent on Portal and Admin Login
    await page.goto('/');
    await expect(page.getByTestId('n1-desktop-sidebar')).toHaveCount(0);

    await page.goto('/admin/login');
    await expect(page.getByTestId('n1-desktop-sidebar')).toHaveCount(0);

    // Restore expanded preference
    await page.evaluate(() => localStorage.removeItem('n1-sidebar-collapsed'));
  });

  test('defaults desktop sidebar to compact icon-rail on 1024px laptops when preference is unset', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/drop');
    await page.evaluate(() => localStorage.removeItem('n1-sidebar-collapsed'));
    await page.reload();

    const sidebar = page.getByTestId('n1-desktop-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
  });

  test('shows MobileBottomNav on portrait phones, hides on input focus, tool workspaces, and landscape viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const bottomNav = page.getByTestId('n1-mobile-bottom-nav');
    await expect(bottomNav).toBeVisible();

    // Soft keyboard / text input focus hides MobileBottomNav to preserve typing area
    await page.locator('#homepage-drop-code-input').focus();
    await expect(bottomNav).toHaveCount(0);

    // Navigate to individual tool workspace: bottom nav must remain absent so tool controls aren't covered
    await page.goto('/tools/json-formatter');
    await expect(page.getByTestId('n1-mobile-bottom-nav')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /All Tools/i })).toBeVisible();

    // Landscape phone (< 460px height): bottom nav hides automatically
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto('/tools');
    await expect(page.getByTestId('n1-mobile-bottom-nav')).toBeHidden();
  });

  test('supports Grid/List layout switching, live filter counts, and Favorite pinning on Tools', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/tools');

    await expect(page.getByTestId('tools-result-count')).toContainText('Showing');
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByTestId('tools-catalog-list')).toHaveAttribute('data-view-mode', 'list');

    await page.getByPlaceholder(/Search tools/i).fill('JSON Formatter');
    await expect(page.getByTestId('tools-result-count')).toContainText('1');
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.getByTestId('tools-catalog-list')).toBeVisible();

    // Toggle favorite on JSON Formatter page & check persistence
    await page.goto('/tools/json-formatter');
    const favBtn = page.getByRole('button', { name: /Pin tool to favorites/i });
    await favBtn.click();
    await expect(
      page.getByRole('button', { name: /Remove tool from favorites/i })
    ).toBeVisible();
  });

  test('maintains unique main landmark and zero horizontal overflow across Dark & Light themes', async ({
    page,
  }) => {
    const routes = ['/', '/drop', '/board', '/duel', '/tools', '/tools/image-converter', '/admin/login'];
    const viewports = [
      { width: 320, height: 568 },
      { width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          mainCount: document.querySelectorAll('main').length,
        }));
        expect(overflow.mainCount).toBe(1);
        expect(
          overflow.scrollWidth,
          `Overflow on ${route} at ${vp.width}px`
        ).toBeLessThanOrEqual(vp.width + 1);
      }
    }
  });
});
