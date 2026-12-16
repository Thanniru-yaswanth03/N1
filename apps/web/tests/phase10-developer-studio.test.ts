import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import {
  compareJsonStructures,
  convertStructuredData,
  csvToJsonObjects,
  detectCsvDelimiter,
  formatJsonText,
  inspectJsonPaths,
  jsonToCsv,
  jsonToTypeScriptInterfaces,
  neutralizeCsvFormula,
  parseJsonSafe,
  validateAndFormatXml,
  yamlToJson,
} from '../src/lib/developer-studio/data-engine';
import {
  buildDownloadablePlaygroundHtml,
  buildPlaygroundSandboxSrcdoc,
  PLAYGROUND_SANDBOX_ATTRS,
  validatePlaygroundMessageEvent,
} from '../src/lib/developer-studio/playground-sandbox';
import {
  buildRequestUrlWithParams,
  exportDraftAsCurl,
  isDestructiveHttpMethod,
  isForbiddenBrowserHeader,
  parseCurlCommand,
} from '../src/lib/developer-studio/api-client';
import {
  exportSqlResultAsCsv,
  hasValidSqliteHeader,
  validateSqlSafety,
} from '../src/lib/developer-studio/sqlite-client';
import {
  analyzeLogs,
  compareEnvFiles,
  computeLineDiff,
  digestTextSha,
  generateCryptoPassword,
  inspectJwtToken,
  transformEncodedText,
} from '../src/lib/developer-studio/utilities-engine';
import {
  buildGradientCss,
  parseAndConvertColor,
  sanitizeDiagramSvg,
} from '../src/lib/developer-studio/visualization-engine';
import { runRegexSafelySync } from '../src/lib/regex-runner';
import { validateToolRegistryConsistency } from '../src/lib/tools/registry';

describe('Phase 10 — Developer Studio Engines, Security & Registry Consistency', () => {
  it('preserves existing 32-tool / 34-operation TOOL_REGISTRY without duplicate bloat', () => {
    const report = validateToolRegistryConsistency();
    expect(report.valid).toBe(true);
    expect(report.toolCount).toBe(32);
    expect(report.operationCount).toBe(34);
  });

  it('round-trips JSON <-> YAML <-> TOML, inspects JSONPath, diffs JSON, and blocks unsafe YAML tags', () => {
    const input = JSON.stringify({
      app: 'n1-dev',
      port: 3000,
      flags: { offline: true, mode: 'local' },
      items: [
        { id: 1, tag: 'core' },
        { id: 2, tag: 'pdf', note: 'optional' },
      ],
    });

    const formatted = formatJsonText(input, 2);
    const asYaml = convertStructuredData(formatted, 'json', 'yaml');
    const backFromYaml = convertStructuredData(asYaml, 'yaml', 'json');
    expect(JSON.parse(backFromYaml)).toEqual(JSON.parse(input));

    const asToml = convertStructuredData(formatted, 'json', 'toml');
    const backFromToml = convertStructuredData(asToml, 'toml', 'json');
    expect(JSON.parse(backFromToml)).toEqual(JSON.parse(input));

    const tree = inspectJsonPaths(JSON.parse(input), 'flags.offline');
    expect(tree.nodes.some(n => n.path === '$.flags.offline')).toBe(true);

    const diff = compareJsonStructures(
      { app: 'n1', port: 3000, removedKey: 1 },
      { app: 'n1', port: '3000', addedKey: true }
    );
    expect(diff.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: '$.removedKey', kind: 'removed' }),
        expect.objectContaining({ path: '$.addedKey', kind: 'added' }),
        expect.objectContaining({ path: '$.port', kind: 'type-changed' }),
      ])
    );

    const ts = jsonToTypeScriptInterfaces(JSON.parse(input), 'Config');
    expect(ts).toContain('export interface Config');
    expect(ts).toContain('note?: string;');

    expect(() => yamlToJson('exploit: !!js/function "function(){return 1}"')).toThrow();
  });

  it('detects malformed JSON locations, protects CSV exports from formula injection, and blocks XML XXE', () => {
    const badJson = parseJsonSafe('{\n  "ok": true,\n  bad\n}');
    expect(badJson.ok).toBe(false);
    expect(badJson.error?.message.length).toBeGreaterThan(0);

    expect(detectCsvDelimiter('name;role;score\nalice;host;10\nbob;user;8')).toBe(';');
    expect(neutralizeCsvFormula('=HYPERLINK("http://evil")')).toBe(`'=HYPERLINK("http://evil")`);
    expect(neutralizeCsvFormula('+1+1')).toBe(`'+1+1`);
    expect(neutralizeCsvFormula('normal-value')).toBe('normal-value');

    const csv = jsonToCsv(
      [
        { user: 'alice', formula: '=CMD|"/c calc"!A0', role: 'admin' },
        { user: 'bob', formula: '@SUM(1,2)', role: 'viewer' },
      ],
      { protectFormulaInjection: true, selectedColumns: ['user', 'formula'] }
    );
    expect(csv).toContain(`'=CMD`);
    expect(csv).toContain(`'@SUM(1,2)`);
    expect(csv).not.toContain('role');

    const parsedCsv = csvToJsonObjects('id,name\n1,"Alice, Jr."');
    expect(parsedCsv).toEqual([{ id: '1', name: 'Alice, Jr.' }]);

    const xxePayload = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>`;
    expect(() => validateAndFormatXml(xxePayload)).toThrow(/DOCTYPE|ENTITY|XXE/i);

    const validXml = validateAndFormatXml('<root><item id="1">ok</item></root>');
    expect(validXml.rootTag).toBe('root');
    expect(validXml.formatted).toContain('<item id="1">ok</item>');
  });

  it('constructs strictly isolated opaque-origin playground srcdoc and validates postMessage channel', () => {
    expect(PLAYGROUND_SANDBOX_ATTRS).toBe('allow-scripts');
    expect(PLAYGROUND_SANDBOX_ATTRS).not.toContain('allow-same-origin');

    const srcdoc = buildPlaygroundSandboxSrcdoc(
      { html: '<p>Hi</p>', css: 'p{color:red}', js: 'console.log(123)' },
      'run_test_1'
    );
    expect(srcdoc).toContain(`connect-src 'none'`);
    expect(srcdoc).toContain(`base-uri 'none'`);

    // Must reject same-origin spoofed messages or mismatched runId
    expect(
      validatePlaygroundMessageEvent(
        {
          origin: 'http://localhost:3000',
          data: { channel: 'n1-dev-playground', runId: 'run_test_1', type: 'console', message: 'spoof' },
        },
        'run_test_1'
      )
    ).toBeNull();
    expect(
      validatePlaygroundMessageEvent(
        {
          origin: 'null',
          data: { channel: 'n1-dev-playground', runId: 'wrong_run', type: 'console', message: 'spoof' },
        },
        'run_test_1'
      )
    ).toBeNull();

    const accepted = validatePlaygroundMessageEvent(
      {
        origin: 'null',
        data: { channel: 'n1-dev-playground', runId: 'run_test_1', type: 'console', level: 'log', message: 'ok' },
      },
      'run_test_1'
    );
    expect(accepted?.message).toBe('ok');

    const exportedHtml = buildDownloadablePlaygroundHtml({
      html: '<div>Export</div>',
      css: 'div{}',
      js: 'console.log(1);',
    });
    expect(exportedHtml).toContain('N1 Playground Export');
  });

  it('parses/exports cURL safely with redacted secrets and flags forbidden browser headers', () => {
    const parsed = parseCurlCommand(
      `curl -X POST "https://api.example.com/items" -H "Authorization: Bearer super_secret_tok" -H "Cookie: sid=123" -d '{"item":1}'`
    );
    expect(parsed.draft.method).toBe('POST');
    expect(parsed.draft.url).toBe('https://api.example.com/items');
    expect(parsed.importedSensitiveCredentials).toBe(true);
    expect(parsed.warnings.some(w => w.includes('Cookie'))).toBe(true);
    expect(isForbiddenBrowserHeader('Cookie')).toBe(true);
    expect(isForbiddenBrowserHeader('Sec-Fetch-Site')).toBe(true);
    expect(isForbiddenBrowserHeader('X-Custom-Header')).toBe(false);
    expect(isDestructiveHttpMethod('DELETE')).toBe(true);
    expect(isDestructiveHttpMethod('GET')).toBe(false);

    const url = buildRequestUrlWithParams('http://localhost:5000/api/test', [
      { id: '1', key: 'q', value: 'dev studio', enabled: true },
      { id: '2', key: 'disabled', value: 'x', enabled: false },
    ]);
    expect(url).toBe('http://localhost:5000/api/test?q=dev+studio');

    const redactedCurl = exportDraftAsCurl(
      {
        method: 'POST',
        url: 'http://localhost:5000/api/test',
        queryParams: [],
        headers: [{ id: 'a', key: 'X-App', value: 'n1', enabled: true }],
        bodyMode: 'json',
        bodyText: '{"ok":true}',
        authMode: 'bearer',
        bearerToken: 'secret-live-token-xyz',
        basicUsername: '',
        basicPassword: '',
        timeoutMs: 5000,
      },
      { includeSensitiveAuth: false }
    );
    expect(redactedCurl).not.toContain('secret-live-token-xyz');
    expect(redactedCurl).toContain('[REDACTED_TOKEN]');
  });

  it('executes genuine SQLite WASM queries, validates DB header, blocks load_extension, and exports valid .sqlite bytes', async () => {
    expect(hasValidSqliteHeader(new Uint8Array([1, 2, 3, 4]))).toBe(false);
    expect(() => validateSqlSafety("SELECT load_extension('evil.so');")).toThrow(/load_extension/i);

    const wasmPath = path.resolve(__dirname, '../public/workers/sql-wasm.wasm');
    expect(fs.existsSync(wasmPath)).toBe(true);

    const SQL = await initSqlJs({
      locateFile: () => wasmPath,
    });
    const db = new SQL.Database();
    db.run('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT); INSERT INTO notes VALUES (1, "=SUM(1)"), (2, "n1-wasm");');
    const res = db.exec('SELECT id, body FROM notes ORDER BY id ASC;');
    expect(res[0]?.columns).toEqual(['id', 'body']);
    expect(res[0]?.values).toEqual([
      [1, '=SUM(1)'],
      [2, 'n1-wasm'],
    ]);

    const csv = exportSqlResultAsCsv({
      columns: res[0]!.columns,
      values: res[0]!.values,
      totalReturned: 2,
      truncated: false,
    });
    expect(csv).toContain(`'=SUM(1)`);

    const exportedBytes = db.export();
    expect(hasValidSqliteHeader(exportedBytes)).toBe(true);
    db.close();

    const reopened = new SQL.Database(exportedBytes);
    const recheck = reopened.exec('SELECT COUNT(*) FROM notes;');
    expect(recheck[0]?.values[0]?.[0]).toBe(2);
    reopened.close();
  });

  it('enforces JWT unverified warning, masks .env secrets, analyzes logs, generates crypto passwords, and bounds regexes', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'alice', name: 'Alice ✓', exp: 4102444800 })).toString('base64url');
    const jwt = inspectJwtToken(`${header}.${payload}.fake_sig`);
    expect(jwt.validFormat).toBe(true);
    expect(jwt.signatureVerified).toBe(false);
    expect(jwt.securityNotice).toContain('Signature NOT verified');
    expect(jwt.payload?.name).toBe('Alice ✓');

    const pw = generateCryptoPassword({
      length: 20,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    expect(pw.password).toHaveLength(20);
    expect(pw.entropyBits).toBeGreaterThan(100);

    const b64 = transformEncodedText('N1 Dev ✓', 'base64-encode');
    expect(transformEncodedText(b64, 'base64-decode')).toBe('N1 Dev ✓');
    const hex = transformEncodedText('N1', 'utf8-hex-encode');
    expect(transformEncodedText(hex, 'utf8-hex-decode')).toBe('N1');

    const sha = await digestTextSha('n1', 'SHA-256');
    expect(sha).toHaveLength(64);

    const diff = computeLineDiff('a\nb\nc', 'a\nx\nc\nd');
    expect(diff.addedLines).toBeGreaterThanOrEqual(2);
    expect(diff.removedLines).toBeGreaterThanOrEqual(1);

    const envRows = compareEnvFiles(
      'PORT=3000\nJWT_SECRET=alpha_secret_999',
      'PORT=5000\nJWT_SECRET=beta_secret_888\nNEW_TOKEN=sk_live_123456'
    );
    const jwtRow = envRows.find(r => r.key === 'JWT_SECRET');
    expect(jwtRow?.isSensitive).toBe(true);
    expect(jwtRow?.maskedLeft).not.toContain('alpha_secret');
    expect(jwtRow?.status).toBe('changed');

    const logs = analyzeLogs(
      '{"level":"error","message":"Crash"}\n2026-12-16T00:00:00Z INFO Ready'
    );
    expect(logs.counts.error).toBe(1);
    expect(logs.counts.info).toBe(1);
    expect(logs.jsonCount).toBe(1);

    const rx = runRegexSafelySync('(\\w+)', 'g', 'one two', 50);
    expect(rx.matches.length).toBe(2);
  });

  it('sanitizes dangerous SVG diagrams and computes valid CSS gradients and WCAG color contrast', () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><foreignObject><div>xss</div></foreignObject><g onload="alert(2)"><a href="javascript:alert(3)"><rect width="10" height="10"/></a></g></svg>';
    const clean = sanitizeDiagramSvg(dirtySvg);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<foreignObject');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('javascript:');

    const grad = buildGradientCss('linear', 90, [
      { id: '1', color: '#7C3AED', position: 0 },
      { id: '2', color: '#06B6D4', position: 100 },
    ]);
    expect(grad).toBe('linear-gradient(90deg, #7C3AED 0%, #06B6D4 100%)');

    const col = parseAndConvertColor('#FFFFFF');
    expect(col.contrastBlack).toBe(21);
    expect(col.palette).toHaveLength(6);
  });
});
