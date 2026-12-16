import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const API_URL = process.env.PLAYWRIGHT_API_URL || 'http://127.0.0.1:5000';
const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

function makeSineWavBuffer(durationSec = 0.25, sampleRate = 8000): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000);
    buf.writeInt16LE(val, 44 + i * 2);
  }
  return buf;
}

test.describe('Phase 19 — Release Candidate End-to-End Verification', () => {
  test('1. SEC-09 Admin logout revokes Bearer session JWT on backend REST routes', async ({
    request,
  }) => {
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASSWORD || 'N1SecureAdminPassword2026!';

    const loginRes = await request.post(`${API_URL}/api/admin/auth/login`, {
      data: { username: adminUser, password: adminPass },
    });
    expect(loginRes.status()).toBe(200);
    const body = (await loginRes.json()) as { data: { token: string } };
    const token = body.data.token;
    expect(token).toBeTruthy();

    const meBefore = await request.get(`${API_URL}/api/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meBefore.status()).toBe(200);

    const logoutRes = await request.post(`${API_URL}/api/admin/auth/logout`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(logoutRes.status()).toBe(200);

    const meAfter = await request.get(`${API_URL}/api/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meAfter.status()).toBe(401);
  });

  test('2. N1 Flow executes real Media workflow template producing verified WAV output & blocks cycle imports', async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/flow`, { waitUntil: 'networkidle' });

    // Load "Video Audio Extract" template cleanly from Library modal
    await page.getByRole('button', { name: /Library & Save/i }).click();
    const dialog = page.getByRole('dialog', { name: /Workflow Library and Presets/i });
    await dialog.getByRole('button', { name: /Templates \(/i }).click();
    await dialog.getByRole('searchbox', { name: 'Filter library items' }).fill('Video Audio Extract');
    await dialog.getByRole('button', { name: 'Open in Editor' }).first().click();

    // Verify cyclic malformed workflow import is safely rejected via JSON input without executing
    await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
      name: 'evil-cycle.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          schemaVersion: 'n1.flow.v1',
          id: 'evil-cycle',
          name: 'Cycle',
          nodes: [
            { id: 'n1', typeId: 'flow.dev.json-format', position: { x: 0, y: 0 }, config: {} },
            { id: 'n2', typeId: 'flow.dev.json-format', position: { x: 100, y: 0 }, config: {} },
          ],
          edges: [
            { id: 'e1', source: 'n1', sourceHandle: 'json', target: 'n2', targetHandle: 'text' },
            { id: 'e2', source: 'n2', sourceHandle: 'json', target: 'n1', targetHandle: 'text' },
          ],
        }),
        'utf8'
      ),
    });
    await expect(page.getByText(/Rejected invalid workflow JSON/i)).toBeVisible({ timeout: 5000 });

    // Stage genuine WAV input & run Media Audio workflow
    const wavBuf = makeSineWavBuffer(0.3);
    await page.locator('input[type="file"][multiple]').first().setInputFiles([
      {
        name: 'sample-tone.wav',
        mimeType: 'audio/wav',
        buffer: wavBuf,
      },
    ]);

    await page.getByRole('button', { name: /Run Workflow/i }).click();
    const outputsSection = page.getByRole('region', { name: /Workflow Final Deliverables/i });
    const downloadBtn = outputsSection.getByRole('button', { name: 'Download', exact: true }).first();
    await expect(downloadBtn).toBeVisible({ timeout: 25000 });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      downloadBtn.click(),
    ]);
    const pathOut = await download.path();
    expect(pathOut).toBeTruthy();
    if (pathOut) {
      const outBytes = fs.readFileSync(pathOut);
      expect(outBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(outBytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
    }
  });

  test('3. Accessibility landmarks, keyboard focus & 200% zoom layout integrity across core routes', async ({
    page,
  }) => {
    const routes = ['/', '/drop', '/board', '/duel', '/tools', '/workspace', '/studio/image', '/privacy'];
    await page.setViewportSize({ width: 640, height: 500 }); // 200% zoom of 1280px width
    for (const r of routes) {
      await page.goto(`${WEB_URL}${r}`, { waitUntil: 'networkidle' });
      const audit = await page.evaluate(() => {
        const mains = document.querySelectorAll('main').length;
        const h1s = document.querySelectorAll('h1').length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        return { mains, h1s, overflow };
      });
      expect(audit.mains).toBe(1);
      expect(audit.h1s).toBeGreaterThanOrEqual(1);
      expect(audit.overflow).toBe(false);
    }

    // Verify Tab keyboard navigation visibly moves focus off body cleanly on Portal
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    // Accessibility checks finish in Test 3 below; add Test 4 for Flow OCR integration!
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? 'BODY');
    expect(activeTag).not.toBe('BODY');
  });

  test('4. N1 Flow executes Local OCR ("Scanned Notes to Text") template producing genuine .txt output', async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/flow`, { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: /Library & Save/i }).click();
    const dialog = page.getByRole('dialog', { name: /Workflow Library and Presets/i });
    await dialog.getByRole('button', { name: /Templates \(/i }).click();
    await dialog.getByRole('searchbox', { name: 'Filter library items' }).fill('Scanned Notes to Text');
    await dialog.getByRole('button', { name: 'Open in Editor' }).first().click();

    // Generate high-contrast PNG fixture with clear text
    const ocrPng = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 480;
        c.height = 140;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText('N1 OCR TEST', 40, 86);
        return new Promise<number[]>(resolve => {
          c.toBlob(async b => {
            resolve(Array.from(new Uint8Array(await b!.arrayBuffer())));
          }, 'image/png');
        });
      })
    );

    await page.locator('input[type="file"][multiple]').first().setInputFiles([
      {
        name: 'scan-note.png',
        mimeType: 'image/png',
        buffer: ocrPng,
      },
    ]);

    await page.getByRole('button', { name: /Run Workflow/i }).click();
    const outputsSection = page.getByRole('region', { name: /Workflow Final Deliverables/i });
    const dlBtn = outputsSection.getByRole('button', { name: 'Download', exact: true }).first();
    await expect(dlBtn).toBeVisible({ timeout: 45000 });

    const [txtDl] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    const txtPath = await txtDl.path();
    expect(txtPath).toBeTruthy();
    if (txtPath) {
      const textOut = fs.readFileSync(txtPath, 'utf8');
      expect(textOut.toUpperCase()).toContain('N1');
    }
  });
});
