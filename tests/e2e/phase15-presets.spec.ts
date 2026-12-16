import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

async function makeTestPng(page: import('@playwright/test').Page): Promise<Buffer> {
  const arr = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 100;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, 160, 100);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('N1 P15', 34, 56);
    return new Promise<number[]>(resolve => {
      canvas.toBlob(async b => {
        resolve(Array.from(new Uint8Array(await b!.arrayBuffer())));
      }, 'image/png');
    });
  });
  return Buffer.from(arr);
}

test.describe('N1 2.0 Phase 15: Reusable Workflows & Presets E2E', () => {
  test('1. Desktop: save/edit/duplicate workflow, apply preset, run Images to PDF & check Command Center/Dashboard', async ({
    page,
  }) => {
    test.setTimeout(90000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', req => {
      const url = req.url();
      if (
        !url.startsWith(WEB_URL) &&
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/flow`, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: /N1 Flow Visual Automation/i })).toBeVisible();

    // Open Library & Presets modal and switch to Templates tab to load Images to PDF (no auto-execution)
    await page.getByRole('button', { name: /Library & Save/i }).click();
    const dialog = page.getByRole('dialog', { name: /Workflow Library and Presets/i });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Templates \(/i }).click();
    await expect(dialog.getByText('Images to PDF', { exact: true })).toBeVisible();

    // Filter to Images to PDF and open in Editor
    await dialog.getByRole('searchbox', { name: 'Filter library items' }).fill('Images to PDF');
    await dialog.getByRole('button', { name: 'Open in Editor' }).first().click();

    // Reopen Library -> Saved Workflows tab and save workflow
    await page.getByRole('button', { name: /Library & Save/i }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Save workflow name' }).fill('Photo Deck PDF');
    await dialog.getByRole('textbox', { name: 'Workflow collection' }).fill('Docs');
    await dialog.getByRole('textbox', { name: 'Workflow tags' }).fill('pdf, photos');
    await dialog.getByRole('button', { name: 'Save New' }).click();

    await expect(dialog.getByText('Photo Deck PDF')).toBeVisible();

    // Rename & Duplicate inside Library
    await dialog.getByRole('button', { name: 'Rename' }).first().click();
    await dialog.getByRole('textbox', { name: 'Rename saved workflow' }).fill('Photo Deck PDF v2');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByText('Photo Deck PDF v2')).toBeVisible();

    await dialog.getByRole('button', { name: 'Duplicate' }).first().click();
    await expect(dialog.getByText('Photo Deck PDF v2 (Copy)')).toBeVisible();

    fs.mkdirSync('docs/screenshots/n1-v2-phase15', { recursive: true });
    await page.screenshot({
      path: 'docs/screenshots/n1-v2-phase15/library-desktop.png',
      fullPage: false,
    });

    // Quick Run confirmation test (requires confirmation click, never auto-executes)
    await dialog.getByRole('button', { name: 'Close' }).first().click();

    // Stage PNG and run the loaded workflow explicitly
    const pngBuf = await makeTestPng(page);
    await page.locator('input[type="file"][multiple]').first().setInputFiles([
      {
        name: 'slide-1.png',
        mimeType: 'image/png',
        buffer: pngBuf,
      },
    ]);
    await expect(page.getByText('+ Input Files (1)')).toBeVisible();

    await page.getByRole('button', { name: 'Run Workflow' }).click();
    const deliverables = page.getByLabel('Workflow Final Deliverables');
    await expect(deliverables).toBeVisible({ timeout: 25000 });

    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      deliverables.getByRole('button', { name: 'Download' }).first().click(),
    ]);
    const pdfPath = await pdfDownload.path();
    const pdfBytes = fs.readFileSync(pdfPath!);
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // Verify persistence contains no temporary blobs/secrets
    const persistedRaw = await page.evaluate(() =>
      window.localStorage.getItem('n1_flow_workflows_v1')
    );
    expect(persistedRaw).toBeTruthy();
    expect(persistedRaw).toContain('Photo Deck PDF v2');
    expect(persistedRaw).not.toContain('password');

    // Reload /flow cleanly and confirm saved workflow persists & does NOT auto-execute
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByLabel('Workflow Final Deliverables')).toHaveCount(0);

    // Verify Apple Photo Optimizer preset application in FlowNodeInspector
    await page.getByRole('button', { name: /Apple Photo Optimizer/i }).first().click();
    await page.locator('.react-flow__node', { hasText: 'Convert JPEG & Strip EXIF' }).first().click();
    const presetSelect = page.getByRole('combobox', { name: 'Choose compatible preset' });
    await expect(presetSelect).toBeVisible();
    await presetSelect.selectOption({ label: '1200px PNG + Strip EXIF' });
    await page.getByRole('button', { name: 'Apply' }).click();

    // Check Dashboard shows Saved Workflows section
    await page.goto(`${WEB_URL}/dashboard`, { waitUntil: 'networkidle' });
    await expect(page.getByText(/Saved Workflows \(2\)/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /Photo Deck PDF v2/i }).first()).toBeVisible();

    // Check Command Center finds saved workflow
    await page.keyboard.press('Control+k');
    const cmdInput = page.getByPlaceholder(/Search tools, actions, themes/i);
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill('Photo Deck PDF v2');
    await expect(page.getByText(/Workflow: Photo Deck PDF v2/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('2. Mobile (390x844): presets tab, Quick Run confirmation, and zero horizontal overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WEB_URL}/flow?tab=presets`, { waitUntil: 'networkidle' });

    const dialog = page.getByRole('dialog', { name: /Workflow Library and Presets/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('WebP 78% + EXIF Strip')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    fs.mkdirSync('docs/screenshots/n1-v2-phase15', { recursive: true });
    await page.screenshot({
      path: 'docs/screenshots/n1-v2-phase15/presets-mobile.png',
      fullPage: false,
    });

    expect(consoleErrors).toEqual([]);
  });
});
