import fs from 'node:fs';
import http from 'node:http';
import { test, expect } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://127.0.0.1:3000';

test.describe('N1 2.0 Phase 10: Developer Studio Real Browser Verification', () => {
  test('1. Data Studio converts JSON->YAML->TS->Diff locally with zero external network uploads & blocks XXE', async ({
    page,
  }) => {
    const unexpectedExternalRequests: string[] = [];
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', req => {
      const url = req.url();
      if (
        !url.startsWith(WEB_URL) &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost')
      ) {
        unexpectedExternalRequests.push(url);
      }
    });

    await page.goto(`${WEB_URL}/studio/developer`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'N1 Developer Studio' })).toBeVisible();

    // JSON -> YAML conversion
    await page.getByRole('button', { name: 'Convert', exact: true }).click();
    const outBox = page.getByLabel('Validated / Converted Output');
    await expect(outBox).toHaveValue(/localProcessing:\s*true/);

    // Switch to TypeScript generation
    await page.getByRole('tab', { name: 'JSON -> TypeScript' }).click();
    await page.getByRole('button', { name: 'Generate TypeScript Interfaces' }).click();
    await expect(outBox).toHaveValue(/export interface DevStudioPayload/);

    // XXE rejection check
    await page.getByRole('tab', { name: 'XML Validator' }).click();
    await page.getByLabel('Input Source').fill(
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>'
    );
    await page.getByRole('button', { name: /Validate & Format XML/i }).click();
    await expect(page.getByText(/XML <!DOCTYPE> \/ <!ENTITY> declarations are blocked/i)).toBeVisible();

    expect(unexpectedExternalRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Code Sandbox executes in opaque null origin, isolates parent DOM/localStorage, and logs safely', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/studio/developer?mode=playground`, {
      waitUntil: 'domcontentloaded',
    });
    await page.evaluate(() => window.localStorage.setItem('n1_secret_sentinel', 'MUST_STAY_ISOLATED'));

    const iframe = page.locator('iframe[title="N1 Isolated Code Playground Preview"]');
    await expect(iframe).toBeVisible();
    const sandboxAttr = await iframe.getAttribute('sandbox');
    expect(sandboxAttr).toBe('allow-scripts');

    // Switch to JS editor and attempt sandbox escape to parent localStorage
    await page.getByLabel('Live preview').uncheck();
    await page.getByRole('tab', { name: 'js', exact: true }).click();
    await page.getByLabel('JS Editor').fill(`
      console.log('ORIGIN=' + String(window.origin));
      try {
        window.parent.localStorage.setItem('n1_secret_sentinel', 'COMPROMISED');
        console.log('ESCAPE_SUCCEEDED');
      } catch (e) {
        console.warn('ESCAPE_BLOCKED:' + e.name);
      }
    `);

    await page.getByRole('button', { name: 'Run Preview' }).click();
    await expect(page.getByText('[LOG] ORIGIN=null')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/\[WARN\] ESCAPE_BLOCKED:/)).toBeVisible();

    const sentinel = await page.evaluate(() => window.localStorage.getItem('n1_secret_sentinel'));
    expect(sentinel).toBe('MUST_STAY_ISOLATED');
  });

  test('3. SQLite Studio runs WASM queries in isolated worker, inspects schema, and exports valid SQLite binary', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/studio/developer?mode=sqlite`, {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.getByRole('button', { name: 'tools_catalog' })).toBeVisible({ timeout: 15000 });
    await page.getByLabel('SQLite Query Editor').fill(
      `CREATE TABLE e2e_items (id INTEGER PRIMARY KEY, name TEXT);\nINSERT INTO e2e_items VALUES (42, 'phase10-ok');\nSELECT * FROM e2e_items;`
    );
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('cell', { name: 'phase10-ok' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: 'e2e_items' })).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export .sqlite' }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    if (filePath) {
      const header = fs.readFileSync(filePath).subarray(0, 15).toString('utf8');
      expect(header).toBe('SQLite format 3');
    }
  });

  test('4. API Studio executes requests against controlled local server, supports cancellation & CORS errors, and never persists tokens', async ({
    page,
  }) => {
    let serverCorsAllowed = true;
    const server = http.createServer((req, res) => {
      if (serverCorsAllowed) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.url === '/slow') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ delayed: true }));
          }
        }, 2500);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          service: 'controlled-e2e',
          authReceived: Boolean(req.headers.authorization),
        })
      );
    });

    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      await page.goto(`${WEB_URL}/studio/developer?mode=api`, {
        waitUntil: 'domcontentloaded',
      });

      await page.getByLabel('Request URL').fill(`http://127.0.0.1:${port}/ping`);
      await page.getByRole('button', { name: 'Auth (RAM)' }).click();
      await page.getByRole('button', { name: 'bearer' }).click();
      await page.getByLabel('Bearer token').fill('EPHEMERAL_TEST_SECRET_999');

      await page.getByRole('button', { name: 'Send Request' }).click();
      await expect(page.getByText('200 OK')).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('"service": "controlled-e2e"')).toBeVisible();
      await expect(page.getByText('"authReceived": true')).toBeVisible();

      // Verify Bearer token is NOT persisted to localStorage
      const storageDump = await page.evaluate(() => JSON.stringify(window.localStorage));
      expect(storageDump).not.toContain('EPHEMERAL_TEST_SECRET_999');

      // Explicit request cancellation
      await page.getByLabel('Request URL').fill(`http://127.0.0.1:${port}/slow`);
      await page.getByRole('button', { name: 'Send Request' }).click();
      await page.getByRole('button', { name: 'Cancel Request' }).click();
      await expect(page.getByText('Request was cancelled by user.')).toBeVisible({ timeout: 5000 });

      // CORS blocked failure check
      serverCorsAllowed = false;
      await page.getByLabel('Request URL').fill(`http://127.0.0.1:${port}/cors-fail`);
      await page.getByRole('button', { name: 'Send Request' }).click();
      await expect(page.getByText(/Browser CORS blocked cross-origin access/i)).toBeVisible({
        timeout: 10000,
      });
    } finally {
      server.close();
    }
  });

  test('5. Utilities (.env secret masking, JWT warning), Visualize (Mermaid) & Smart Clipboard handoff work without overflow', async ({
    page,
  }) => {
    await page.goto(`${WEB_URL}/studio/developer?mode=utilities`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByText(/Signature NOT verified/i)).toBeVisible();

    await page.getByRole('tab', { name: '.env Compare' }).click();
    await expect(page.getByRole('cell', { name: 'JWT_SECRET' })).toBeVisible();
    await expect(page.getByRole('table')).not.toContainText('dev_local_secret_9876');

    await page.getByRole('button', { name: 'Visualize & Git' }).click();
    await page.getByRole('button', { name: 'Render Diagram' }).click();
    await expect(page.locator('svg.flowchart')).toContainText('N1 Local Worker', { timeout: 15000 });

    // Overflow audit across mobile & desktop
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(1);
    }

    // Cross-service Smart Clipboard -> Developer Studio handoff
    await page.getByRole('button', { name: 'Data Studio' }).click();
    await page.getByLabel('Input Source').fill('{"handoff":"clipboard-to-dev-studio","ok":true}');
    await page.getByRole('button', { name: '+ N1 Clipboard' }).click();
    await page.getByRole('button', { name: /N1 Clipboard/i }).first().click();
    await expect(page.getByRole('button', { name: 'Dev Studio' }).first()).toBeVisible({
      timeout: 5000,
    });
  });
});
