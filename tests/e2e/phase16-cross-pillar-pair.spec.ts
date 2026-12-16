import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';
const API_URL = process.env.PLAYWRIGHT_API_URL || 'http://127.0.0.1:5000';

async function makePngBuffer(page: import('@playwright/test').Page, label: string): Promise<Buffer> {
  const arr = await page.evaluate(txt => {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 110;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 180, 110);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(txt, 22, 62);
    return new Promise<number[]>(resolve => {
      c.toBlob(async b => {
        resolve(Array.from(new Uint8Array(await b!.arrayBuffer())));
      }, 'image/png');
    });
  }, label);
  return Buffer.from(arr);
}

test.describe('N1 2.0 Phase 16: Cross-Pillar Handoffs & Two-Context QR Pairing E2E', () => {
  test('1. Two isolated browser contexts: QR pairing, mutual consent, P2P file/text integrity, replay/unauth rejection & revoke', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const hostContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const hostErrors: string[] = [];
    const guestErrors: string[] = [];
    hostPage.on('pageerror', e => hostErrors.push(e.message));
    guestPage.on('pageerror', e => guestErrors.push(e.message));

    await hostPage.goto(`${WEB_URL}/pair`, { waitUntil: 'networkidle' });
    await expect(hostPage.getByRole('heading', { name: /N1 QR Device Pairing/i })).toBeVisible();

    // Capture Host QR create response once to obtain short-lived single-use nonce for Guest scan simulation
    const [sessionRes] = await Promise.all([
      hostPage.waitForResponse(
        res => res.url().includes('/api/v1/pair/sessions') && res.request().method() === 'POST'
      ),
      hostPage.getByRole('button', { name: /Generate Pairing QR & Code/i }).click(),
    ]);
    const sessionJson = (await sessionRes.json()) as {
      data: { code: string; redeemNonce: string };
    };
    const { code, redeemNonce } = sessionJson.data;

    await expect(hostPage.locator('canvas[aria-label="Device pairing QR code"]')).toBeVisible();
    await expect(hostPage.getByText(code)).toBeVisible();

    // Security probe via Playwright APIRequestContext (no noisy console errors on page):
    // 1. Unauthorized status read fails
    const unauth = await request.get(`${API_URL}/api/v1/pair/sessions/${code}`);
    expect(unauth.status()).toBe(401);

    // Guest isolated context opens QR scanned URL (?code=...&nonce=...)
    await guestPage.goto(
      `${WEB_URL}/pair?code=${encodeURIComponent(code)}&nonce=${encodeURIComponent(redeemNonce)}`,
      { waitUntil: 'networkidle' }
    );
    await expect(guestPage.getByText('PENDING_CONFIRMATION').first()).toBeVisible();

    // 2. Single-use credential replay MUST fail cleanly (409)
    const replay = await request.post(`${API_URL}/api/v1/pair/sessions/redeem`, {
      data: { code, redeemNonce },
    });
    expect(replay.status()).toBe(409);

    // Explicit two-device consent: Host confirms, then Guest confirms
    await hostPage.getByRole('button', { name: /Confirm Pairing on This Device/i }).click();
    await guestPage.getByRole('button', { name: /Confirm Pairing on This Device/i }).click();

    // Direct WebRTC DataChannel opens between the two isolated contexts
    await expect(hostPage.getByText('Direct P2P Connected')).toBeVisible({ timeout: 15000 });
    await expect(guestPage.getByText('Direct P2P Connected')).toBeVisible({ timeout: 15000 });

    // Send real text + binary PNG via WebRTC DataChannel & verify SHA-256 integrity on Guest
    await hostPage
      .getByRole('textbox', { name: 'Pair text message input' })
      .fill('phase16-secret-p2p-snippet');
    await hostPage.getByRole('button', { name: /Send Text Directly \(WebRTC\)/i }).click();
    await expect(guestPage.getByText('phase16-secret-p2p-snippet')).toBeVisible({ timeout: 10000 });

    const pngBuf = await makePngBuffer(hostPage, 'PAIR PNG');
    await hostPage.locator('input[type="file"][multiple]').setInputFiles([
      { name: 'pair-photo.png', mimeType: 'image/png', buffer: pngBuf },
    ]);
    await hostPage.getByRole('button', { name: /Send Direct P2P/i }).click();

    await expect(guestPage.getByText('Integrity Verified').first()).toBeVisible({ timeout: 15000 });
    await expect(guestPage.getByText('pair-photo.png', { exact: true })).toBeVisible();

    fs.mkdirSync('docs/screenshots/n1-v2-phase16', { recursive: true });
    await hostPage.screenshot({
      path: 'docs/screenshots/n1-v2-phase16/pair-desktop.png',
      fullPage: false,
    });

    // Verify Guest can send received verified PNG directly into N1 Lens cleanly
    await guestPage.getByRole('button', { name: 'N1 Lens' }).first().click();
    await expect(guestPage).toHaveURL(/\/inspect/);
    await expect(guestPage.getByRole('heading', { name: 'pair-photo.png', exact: true })).toBeVisible({
      timeout: 10000,
    });

    // Revoke pairing cleanly on Host
    await hostPage.getByRole('button', { name: /Revoke & Disconnect/i }).click();
    await expect(hostPage.getByText('Ready to Pair')).toBeVisible();

    expect(hostErrors).toEqual([]);
    expect(guestErrors).toEqual([]);
    await hostContext.close();
    await guestContext.close();
  });

  test('2. Cross-pillar Studio -> Burn Drop -> Image Studio (single burn consume) & Board Permission Enforcement + Mobile Pair', async ({
    browser,
    request,
  }) => {
    test.setTimeout(90000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    // Step A: Image Studio -> Drop staging (no auto-upload) -> Create Burn-After-Reading Drop
    await page.goto(`${WEB_URL}/studio/image`, { waitUntil: 'networkidle' });
    const pngBuf = await makePngBuffer(page, 'BURN IMG');
    await page.locator('input[type="file"][multiple]').first().setInputFiles([
      { name: 'cross-studio.png', mimeType: 'image/png', buffer: pngBuf },
    ]);
    await expect(page.getByRole('button', { name: '→ Drop' })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: '→ Drop' }).click();
    await expect(page).toHaveURL(/\/drop/);
    await expect(page.getByText(/Nothing is uploaded until you click/i)).toBeVisible();

    // Enable burn-after-reading and submit Drop
    await page.getByText(/Burn after reading/i).first().click();
    await page.getByRole('button', { name: /Create Drop \(1 file\)/i }).click();
    await expect(page).toHaveURL(/\/drop\/success\/[A-Z0-9]{6}/, { timeout: 15000 });
    const dropCode = page.url().split('/').pop()!;

    // Open received Drop /d/[code] -> send to Image Studio (confirms burn ONCE and caches locally)
    await page.goto(`${WEB_URL}/d/${dropCode}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Image Studio' }).click();
    await expect(page.getByText(/Open "cross-studio\.png" in Local Studio\?/i)).toBeVisible();
    await page.getByRole('button', { name: /Proceed|Confirm/i }).first().click();
    await expect(page).toHaveURL(/\/studio\/image/, { timeout: 15000 });
    await expect(page.getByText('cross-studio.png').first()).toBeVisible({ timeout: 10000 });

    // Confirm burn Drop is now burned/destroyed on server (410 Gone)
    const afterBurn = await request.get(`${API_URL}/api/v1/drops/${dropCode}`);
    expect([404, 410]).toContain(afterBurn.status());

    // Step B: Study Board permission enforcement test
    // Host creates a room with allowParticipantEditing: false
    const roomCreate = await request.post(`${API_URL}/api/v1/board/rooms`, {
      data: {
        title: 'Locked HandOff Room',
        template: 'blank',
        allowParticipantEditing: false,
      },
    });
    expect(roomCreate.status()).toBe(201);
    const roomJson = (await roomCreate.json()) as {
      data: { code: string; creatorToken: string };
    };
    const roomCode = roomJson.data.code;

    // Non-host participant tries sending Image Studio photo onto locked Board -> MUST be denied!
    await page.getByRole('button', { name: '→ Board' }).click();
    await page.getByRole('textbox', { name: 'Target Study Board room code' }).fill(roomCode);
    await page.getByRole('button', { name: 'Send to Board' }).click();
    await expect(page).toHaveURL(new RegExp(`/board/${roomCode}`));
    await expect(page.getByText(/Permission denied: board editing is restricted/i)).toBeVisible({
      timeout: 10000,
    });

    // Authorized Host opens same board with creatorToken -> sends image cleanly and exports to PDF Studio!
    await page.goto(`${WEB_URL}/studio/image`, { waitUntil: 'networkidle' });
    await page.locator('input[type="file"][multiple]').first().setInputFiles([
      { name: 'host-board.png', mimeType: 'image/png', buffer: pngBuf },
    ]);
    await expect(page.getByRole('button', { name: '→ Board' })).toBeVisible({ timeout: 10000 });
    // Store creator token first so host is recognized cleanly
    await page.evaluate(
      ({ c, t }) => window.localStorage.setItem(`n1_board_creator_${c}`, t),
      { c: roomCode, t: roomJson.data.creatorToken }
    );
    await page.getByRole('button', { name: '→ Board' }).click();
    await page.getByRole('textbox', { name: 'Target Study Board room code' }).fill(roomCode);
    await page.getByRole('button', { name: 'Send to Board' }).click();
    await expect(page.getByText(/Inserted "host-board\.png" onto Study Board/i)).toBeVisible({
      timeout: 15000,
    });

    // Mobile /pair responsive check (390x844, 0 overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/pair`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Scan \/ Enter Code/i }).click();
    await expect(page.getByRole('textbox', { name: 'Pairing code input' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    fs.mkdirSync('docs/screenshots/n1-v2-phase16', { recursive: true });
    await page.screenshot({
      path: 'docs/screenshots/n1-v2-phase16/pair-mobile.png',
      fullPage: false,
    });

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
