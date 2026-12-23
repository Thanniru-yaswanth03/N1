import { test, expect } from '@playwright/test';

const WEB = 'http://localhost:3000';

test('Phase 40 — Live 2-client Quably Duel match, review summary, and cancelable rematch wait', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });

  try {
    const hPage = await hostCtx.newPage();
    await hPage.goto(`${WEB}/duel`, { waitUntil: 'domcontentloaded' });
    await hPage.getByRole('button', { name: /Java\b/i }).first().click();
    await hPage.getByRole('button', { name: /^easy$/i }).click();
    await hPage.getByRole('button', { name: '3', exact: true }).click();
    await hPage.locator('input[placeholder*="name" i], input[placeholder*="nickname" i]').first().fill('HostAlpha');
    await hPage.getByRole('button', { name: /Create.*Challenge|Start.*Duel|Create Room/i }).first().click();
    await hPage.waitForURL(/\/duel\/[A-Z0-9]{6}/, { timeout: 15000 });
    const code = hPage.url().split('/').pop()!;

    // Guest enters nickname on /duel and clicks Join Duel -> nickname carries over!
    const gPage = await guestCtx.newPage();
    await gPage.goto(`${WEB}/duel`, { waitUntil: 'domcontentloaded' });
    await gPage.locator('input[placeholder*="name" i], input[placeholder*="nickname" i]').first().fill('GuestBeta');
    await gPage.getByLabel(/6-character duel room code/i).fill(code);
    await gPage.getByRole('button', { name: /Join Duel/i }).click();
    await gPage.waitForURL(new RegExp(`/duel/${code}`), { timeout: 15000 });

    // Confirm guest lobby/join button if shown
    const joinBtn = gPage.getByRole('button', { name: /Join|Ready|Accept/i }).first();
    if (await joinBtn.count()) {
      await joinBtn.click();
    }

    // Wait for match start & answer 3 questions on both sides quickly
    for (let q = 0; q < 3; q++) {
      await hPage.waitForTimeout(400);
      const hOpt = hPage.locator('button[data-option-index="0"], button:has-text("A.")').first();
      if (await hOpt.count()) await hOpt.click().catch(() => {});
      const gOpt = gPage.locator('button[data-option-index="1"], button:has-text("B.")').first();
      if (await gOpt.count()) await gOpt.click().catch(() => {});
    }

    // Check results screen appears with accurate "of 3 correct" wording and NO literal "(+pts)"
    await expect(hPage.getByText(/of 3 correct/i).first()).toBeVisible({ timeout: 25000 });
    await expect(hPage.getByText('Correct (+pts)')).toHaveCount(0);

    // Click Play again -> Cancel wait button appears
    await hPage.getByRole('button', { name: /Play again/i }).click();
    await expect(hPage.getByRole('button', { name: /Cancel wait/i })).toBeVisible({ timeout: 5000 });
    await hPage.getByRole('button', { name: /Cancel wait/i }).click();
    await expect(hPage.getByRole('button', { name: /Play again/i })).toBeVisible({ timeout: 5000 });
  } finally {
    await hostCtx.close();
    await guestCtx.close();
  }
});
