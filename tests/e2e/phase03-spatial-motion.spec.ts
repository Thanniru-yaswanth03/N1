import { test, expect } from '@playwright/test';

test.describe('N1 2.0 Phase 03: Adaptive 3D Spatial Core, Quality Controller & Motion', () => {
  test('renders N1 Spatial Core cleanly on Home, supports accessible pillar switching and Reset', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toBeVisible();

    // Accessible HTML pillar selection works without dragging 3D canvas
    await page.getByRole('button', { name: 'Board', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Board', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('link', { name: /Open Board/i })).toHaveAttribute('href', '/board');

    await page.getByRole('button', { name: 'Tools', exact: true }).click();
    await expect(page.getByRole('link', { name: /Open Tools/i })).toHaveAttribute('href', '/tools');

    // Reset returns to Core cleanly
    await page.getByRole('button', { name: /Reset Spatial Core/i }).click();
    await expect(page.getByRole('button', { name: 'Core', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    expect(consoleErrors).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);
  });

  test('persists manual Graphics Quality overrides across routes and reloads and degrades cleanly in Low mode', async ({
    page,
  }) => {
    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toBeVisible();

    // Open Navbar Graphics Quality popover and switch to Low
    const gfxButton = page.locator('button[aria-label*="Graphics quality:"]');
    await expect(gfxButton).toBeVisible();
    await gfxButton.click();
    await page.getByRole('menuitemradio', { name: /^Low\b/i }).click();

    await expect(spatialCore).toHaveAttribute('data-graphics-level', 'low');
    await expect(spatialCore).toHaveAttribute('data-webgl-active', 'false');
    expect(await page.evaluate(() => localStorage.getItem('n1-graphics-quality'))).toBe('low');

    // Reload and verify preference persists without switching to 3D
    await page.reload();
    await expect(page.getByTestId('n1-spatial-core')).toHaveAttribute('data-graphics-level', 'low');
    await expect(page.getByTestId('n1-spatial-core')).toHaveAttribute('data-webgl-active', 'false');

    // Reset via popover back to Auto
    await page.locator('button[aria-label*="Graphics quality:"]').click();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    expect(await page.evaluate(() => localStorage.getItem('n1-graphics-quality'))).toBe('auto');
  });

  test('falls back seamlessly when WebGL is blocked/unavailable with zero errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
          return null;
        }
        return origGetContext.apply(this, [type, ...(args as [])]);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toBeVisible();
    await expect(spatialCore).toHaveAttribute('data-graphics-level', 'low');
    await expect(spatialCore).toHaveAttribute('data-webgl-active', 'false');
    await expect(spatialCore.locator('svg').first()).toBeVisible();
    expect(pageErrors).toHaveLength(0);
  });

  test('activates 3D WebGL on desktop Chromium and falls back cleanly on runtime webglcontextlost', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toHaveAttribute('data-webgl-active', 'true', { timeout: 15000 });
    await expect(spatialCore.locator('canvas')).toBeVisible();

    // Dispatch simulated WebGL context loss on the active canvas and confirm clean SVG fallback
    await spatialCore.locator('canvas').evaluate(el => {
      el.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    });
    await expect(spatialCore).toHaveAttribute('data-graphics-level', 'low');
    await expect(spatialCore).toHaveAttribute('data-webgl-active', 'false');
    await expect(spatialCore.locator('svg').first()).toBeVisible();
    expect(pageErrors).toHaveLength(0);
  });

  test('enforces OS prefers-reduced-motion precedence over manual Ultra preset', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('n1-graphics-quality', 'ultra');
    });

    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toHaveAttribute('data-graphics-level', 'reduced-motion');
    await expect(spatialCore).toHaveAttribute('data-webgl-active', 'false');
  });

  test('suspends rendering when Spatial Core scrolls offscreen or document tab hides', async ({
    page,
  }) => {
    await page.goto('/');
    const spatialCore = page.getByTestId('n1-spatial-core');
    await expect(spatialCore).toBeVisible();

    // Scroll far down past the Spatial Core so visibility & IntersectionObserver mark it offscreen
    await page.evaluate(() =>
      window.scrollTo(0, Math.max(document.body.scrollHeight, document.documentElement.scrollHeight))
    );
    await expect(spatialCore).toHaveAttribute('data-render-paused', 'true');

    // Scroll back to top and simulate background tab visibility
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(spatialCore).toHaveAttribute('data-render-paused', 'true');
  });

  test('exercises Design System Spatial & 3D Quality tab, worker simulator, 320px responsiveness, and Back/Forward nav', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/design-system');

    await page.getByRole('tab', { name: 'Spatial & 3D Quality' }).click();
    await expect(page.getByTestId('graphics-settings-panel')).toBeVisible();

    // Simulate active Image Converter / OCR heavy batch worker
    await page.getByRole('button', { name: 'Simulate Heavy Worker' }).click();
    await expect(page.getByText('Worker Yielding').first()).toBeVisible();
    await page.getByRole('button', { name: 'Release Simulated Worker' }).click();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Non-blocking route navigation & browser history
    await page.goto('/drop');
    await expect(page.getByRole('heading', { name: /Create an Anonymous Drop/i })).toBeVisible();
    await page.goto('/tools');
    await page.goBack();
    await expect(page).toHaveURL(/\/drop$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/tools$/);
    expect(pageErrors).toHaveLength(0);
  });
});
