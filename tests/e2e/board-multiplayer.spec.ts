import { test, expect } from '@playwright/test';

test.describe('N1 Study Board Multi-Client Synchronization & Host Controls E2E Suite', () => {
  test('Collaborative Board: Host & User roles, presentation mode, permission locking, and mobile layout', async ({
    browser,
  }) => {
    // 1. Browser Context A: Host creates a new Study Board
    const contextA = await browser.newContext();
    await contextA.grantPermissions(['clipboard-read', 'clipboard-write']);
    const pageA = await contextA.newPage();
    await pageA.goto('/board');

    // Launch anonymous study board
    await pageA.locator('button', { hasText: 'Create Anonymous Study Board →' }).click();
    await pageA.waitForURL(/\/board\/[A-Z0-9]{6}/);
    const roomCode = pageA.url().match(/\/board\/([A-Z0-9]{6})/)![1];

    // Verify room code badge and connected status on Host browser
    await expect(pageA.locator(`text=${roomCode}`).first()).toBeVisible();
    await expect(pageA.locator('text=CONNECTED').first()).toBeVisible();

    // Verify Host role indicator and Host Controls trigger are visible on Creator screen
    await expect(pageA.getByRole('button', { name: 'Host Controls' }).first()).toBeVisible();
    await expect(pageA.locator('header button', { hasText: 'Host Controls' })).toBeVisible();

    // 2. Browser Context B: Guest joins the same board room via shared link
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await pageB.goto(`/board/${roomCode}`);

    // Verify Guest joins and connects successfully
    await expect(pageB.locator(`text=${roomCode}`).first()).toBeVisible();
    await expect(pageB.locator('text=CONNECTED').first()).toBeVisible();

    // Verify User role indicator and viewport sync indicator on Participant screen
    await expect(pageB.locator('header').locator('text=User').first()).toBeVisible();
    await expect(
      pageB.locator('text=Focusing on Admin').or(pageB.locator('text=Follow Admin'))
    ).toBeVisible();

    // 3. Test Broadcast Screen Toggle inside Host Controls on Host
    const hostControlsBtn = pageA.locator('header button', { hasText: 'Host Controls' });
    await hostControlsBtn.click();
    await pageA.getByRole('button', { name: /Broadcast Screen to All/i }).click();
    await expect(pageA.locator('header').locator('text=Live').first()).toBeVisible();

    // Stop broadcast cleanly
    await hostControlsBtn.click();
    await pageA.getByRole('button', { name: /Stop Broadcast/i }).click();

    // 4. Test Host locking and unlocking Participant editing via Host Controls
    await hostControlsBtn.click();
    const lockBtn = pageA.getByRole('button', { name: /Lock Board Editing/i });
    await expect(lockBtn).toBeVisible();
    await lockBtn.click();

    // Host sees Locked state in dropdown
    await expect(pageA.getByRole('button', { name: /Unlock Board Editing/i })).toBeVisible();

    // Guest screen immediately switches to "View Only" without refresh
    await expect(pageB.locator('text=View Only').first()).toBeVisible();

    // Unlock back from Host Controls
    await pageA.getByRole('button', { name: /Unlock Board Editing/i }).click();
    await expect(pageA.getByRole('button', { name: /Lock Board Editing/i })).toBeVisible();
    await expect(pageB.locator('text=View Only')).toHaveCount(0);

    // Close Host Controls dropdown cleanly via Escape
    await pageA.keyboard.press('Escape');

    // 5. Test Share Modal on Host
    const shareBtn = pageA.locator('header button', { hasText: 'Share' });
    await expect(shareBtn).toBeVisible();
    await shareBtn.click();

    // Verify Share Modal rendered with link & QR
    await expect(pageA.locator('text=Share Study Room')).toBeVisible();
    const copyBtn = pageA.getByRole('button', { name: 'Copy', exact: true });
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();
    await expect(pageA.locator('text=Copied!')).toBeVisible();

    // Close Share Modal
    await pageA.keyboard.press('Escape');

    // 6. Test Export dropdown on Host
    const exportBtn = pageA.locator('header button', { hasText: 'Export' });
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    // Verify Export options are visible
    await expect(pageA.locator('text=Export as PNG')).toBeVisible();
    await expect(pageA.locator('text=Export as SVG')).toBeVisible();
    await expect(pageA.locator('text=Export as JSON')).toBeVisible();

    // Close Export menu
    await pageA.keyboard.press('Escape');

    // 7. Test Mobile Viewport Layout (no overflow and primary actions remain visible)
    await pageB.setViewportSize({ width: 375, height: 667 });
    await expect(pageB.locator(`text=${roomCode}`).first()).toBeVisible();
    await expect(pageB.locator('header button', { hasText: 'Share' })).toBeVisible();
    await expect(pageB.locator('canvas').first()).toBeVisible();
    const mobileOverflow = await pageB.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);

    // Cleanup contexts
    await pageA.close();
    await pageB.close();
    await contextA.close();
    await contextB.close();
  });
});
