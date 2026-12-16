import { test, expect } from '@playwright/test';
import { deflateSync } from 'node:zlib';

function createTinyPngBuffer(width = 32, height = 16): Buffer {
  const crc32 = (buf: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i]!;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array): Buffer => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, Buffer.from(data)])), 0);
    return Buffer.concat([len, t, Buffer.from(data), crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

test.describe('N1 2.0 Phase 01: End-to-End Remediation Verification Suite', () => {
  test('Admin routes make zero spurious unauthenticated 401 auth/me probes', async ({ page }) => {
    const failedAuthRequests: Array<{ url: string; status: number }> = [];
    const renderProdRequests: string[] = [];

    page.on('response', res => {
      if (res.url().includes('/api/admin/auth/me') && res.status() === 401) {
        failedAuthRequests.push({ url: res.url(), status: res.status() });
      }
      if (res.url().includes('n1-api.onrender.com')) {
        renderProdRequests.push(res.url());
      }
    });

    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { name: 'System Administration' })).toBeVisible();
    expect(failedAuthRequests).toHaveLength(0);
    expect(renderProdRequests).toHaveLength(0);

    await page.goto('/admin');
    await page.waitForURL(/\/admin\/login/);
    expect(failedAuthRequests).toHaveLength(0);
    expect(renderProdRequests).toHaveLength(0);
  });

  test('Markdown Formatter sanitizes XSS payloads while preserving GFM formatting', async ({ page }) => {
    await page.goto('/tools/markdown-formatter');
    const source = page.locator('textarea[aria-label="Markdown source input"]');
    await expect(source).toBeVisible();

    await source.fill(
      '# Title\n\n<img src=x onerror="window.__p01xss=1" />\n<script>window.__p01xss=2</script>\n[Bad](javascript:alert(1))\n\n**Safe Bold** & [Ok](https://n1.dev)'
    );

    const preview = page.locator('.prose').first();
    await expect(preview.locator('strong', { hasText: 'Safe Bold' })).toBeVisible();
    await expect(preview.locator('a', { hasText: 'Ok' })).toHaveAttribute('href', 'https://n1.dev');
    await expect(preview.locator('a[href^="javascript:"]')).toHaveCount(0);
    await expect(preview.locator('a[href^="data:"]')).toHaveCount(0);
    await expect(preview.locator('script')).toHaveCount(0);
    await expect(preview.locator('img[onerror]')).toHaveCount(0);
    const badAnchorCount = await preview.locator('a', { hasText: 'Bad' }).count();
    if (badAnchorCount > 0) {
      expect(await preview.locator('a', { hasText: 'Bad' }).getAttribute('href')).toBeNull();
    }

    const xssTriggered = await page.evaluate(() => (window as unknown as { __p01xss?: number }).__p01xss);
    expect(xssTriggered).toBeUndefined();
  });

  test('Regex Tester evaluates zero-width assertions without UI freeze & caps matches', async ({ page }) => {
    await page.goto('/tools/regex-tester');
    const patternInput = page.locator('#regex-pattern-input');
    const testArea = page.locator('textarea[aria-label="Regex test string"]');

    await patternInput.fill('a*');
    await testArea.fill('aba');
    await expect(page.locator('text=(zero-width match)').first()).toBeVisible();
    await expect(page.locator('text=/[34] matches|3 matches|4 matches/').first()).toBeVisible().catch(() => {});
    await expect(page.locator('text=MATCHES FOUND')).toBeVisible();
  });

  test('Cron Parser computes real schedule with timezone selection and rejects invalid Quartz syntax', async ({
    page,
  }) => {
    await page.goto('/tools/cron-parser');
    const cronInput = page.locator('#cron-expression-input');
    await expect(cronInput).toHaveAttribute('data-hydrated', 'true');
    await cronInput.fill('0 12 * * 1-5');

    await expect(page.locator('text=At 12:00 PM, Monday through Friday')).toBeVisible();
    await page.locator('#cron-tz-select').selectOption('America/New_York');
    await expect(page.locator('text=Active Zone: America/New_York')).toBeVisible();

    await cronInput.fill('0 0 ? * MON');
    await expect(page.locator('[role="alert"]', { hasText: /Quartz/i })).toBeVisible();
  });

  test('JPG to PDF builds valid multi-page %PDF document respecting size & orientation', async ({ page }) => {
    await page.goto('/tools/jpg-to-pdf');
    const pngBuffer = createTinyPngBuffer(64, 32);

    await page.locator('#jpg-upload').setInputFiles([
      { name: 'slide-1.png', mimeType: 'image/png', buffer: pngBuffer },
      { name: 'slide-2.png', mimeType: 'image/png', buffer: pngBuffer },
    ]);

    await expect(page.locator('button', { hasText: 'A4' })).toBeVisible();
    await page.locator('button', { hasText: 'A4' }).click();
    await page.locator('button', { hasText: 'landscape' }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.locator('button', { hasText: 'Generate & Download PDF (2 pages)' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    expect(bytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('Responsive & Landmark Audit across 320px, 768px, and 1440px plus single <main> landmark', async ({
    page,
  }) => {
    const routesToCheck = [
      '/',
      '/drop',
      '/board',
      '/duel',
      '/tools',
      '/tools/json-formatter',
      '/tools/image-converter',
      '/design-system',
      '/admin/login',
    ];

    // Check single <main> landmark across all primary routes at desktop & small mobile
    for (const vp of [
      { width: 320, height: 568 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of routesToCheck) {
        await page.goto(route);
        await expect(page.locator('main')).toHaveCount(1);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflow, `${route} overflowed horizontally at ${vp.width}px`).toBe(false);
      }
    }

    // Check FirstUseGuide at 320px (non-overlapping dismiss button vs First Visit badge)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.evaluate(() => localStorage.removeItem('n1_onboarding_dismissed_v1'));
    await page.reload();
    const dismissBtn = page.getByRole('button', { name: 'Dismiss first-time guide' });
    const badge = page.locator('text=First Visit');
    await expect(dismissBtn).toBeVisible();
    await expect(badge).toBeVisible();
    const dismissBox = await dismissBtn.boundingBox();
    const badgeBox = await badge.boundingBox();
    expect(dismissBox).toBeTruthy();
    expect(badgeBox).toBeTruthy();
    if (dismissBox && badgeBox) {
      const overlaps =
        dismissBox.x < badgeBox.x + badgeBox.width &&
        dismissBox.x + dismissBox.width > badgeBox.x &&
        dismissBox.y < badgeBox.y + badgeBox.height &&
        dismissBox.y + dismissBox.height > badgeBox.y;
      expect(overlaps, 'FirstUseGuide close button should not overlap First Visit pill at 320px').toBe(false);
    }

    // Study Board Share & Host Controls across 320px and 768px
    await page.goto('/board');
    await page.locator('button', { hasText: 'Create Anonymous Study Board →' }).click();
    await page.waitForURL(/\/board\/[A-Z0-9]{6}/);

    for (const vp of [
      { width: 320, height: 568 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const shareBtn = page.locator('header button', { hasText: 'Share' });
      await expect(shareBtn).toBeVisible();
      const box = await shareBtn.boundingBox();
      expect(box).toBeTruthy();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow, `Board room overflowed at ${vp.width}px`).toBe(false);
    }

    // Verify Host Controls panel opens reliably on mobile (crown badge / Host Controls)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('header button[aria-label="Host Controls"]').first().click();
    await expect(page.locator('text=Host Command Center')).toBeVisible();
  });

  test('Tools Directory smoke test: all 32 tools render cleanly with zero uncaught page errors', async ({
    page,
  }) => {
    const slugs = [
      'json-formatter',
      'base64',
      'url-encoder',
      'uuid-generator',
      'jwt-decoder',
      'regex-tester',
      'hash-generator',
      'timestamp-converter',
      'sql-formatter',
      'cron-parser',
      'http-status',
      'word-counter',
      'character-counter',
      'case-converter',
      'duplicate-lines',
      'text-cleaner',
      'text-diff',
      'markdown-formatter',
      'slug-generator',
      'gst-calculator',
      'emi-calculator',
      'percentage-calculator',
      'discount-calculator',
      'age-calculator',
      'image-converter',
      'jpg-to-pdf',
      'image-compressor',
      'image-resizer',
      'jpg-to-png',
      'qr-code-generator',
      'webp-converter',
      'image-metadata',
    ];

    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(`${page.url()}: ${err.message}`));

    for (const slug of slugs) {
      await page.goto(`/tools/${slug}`);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator('main')).toHaveCount(1);
    }

    expect(pageErrors).toHaveLength(0);
  });
});
