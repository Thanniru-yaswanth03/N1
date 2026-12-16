import { describe, it, expect } from 'vitest';
import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFDict, PDFName, PDFNumber } from 'pdf-lib';
import { renderSafeMarkdown } from '../src/lib/markdown-safe';
import { runRegexSafelySync } from '../src/lib/regex-runner';
import { evaluateCronExpression } from '../src/lib/cron-helper';
import { buildPdfFromImages } from '../src/lib/pdf-builder';
import { buildBoardSvgString } from '../src/lib/board-export';
import { resolvePublicApiUrl, resolvePublicWsUrl } from '../src/lib/env';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, Buffer.from(data), crcBuf]);
}

function createSolidPng(width: number, height: number): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const idx = y * stride + 1 + x * 3;
      raw[idx] = 64;
      raw[idx + 1] = 160;
      raw[idx + 2] = 220;
    }
  }
  const idatData = deflateSync(raw);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idatData),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

describe('N1 2.0 Phase 01: Tools Security, Precision & Regression Suite', () => {
  describe('SEC-02: Safe Sanitized Markdown Rendering', () => {
    it('neutralizes script tags, inline event handlers, iframes, SVG XSS, and unsafe protocols', () => {
      const vectors = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)" />',
        '<svg onload="alert(1)"><circle r="10"/></svg>',
        '<iframe src="https://evil.example"></iframe>',
        '[Click me](javascript:alert(1))',
        '[Encoded](&#106;&#97;vascript:alert(1))',
        '<a href="data:text/html,<script>alert(1)</script>">Bad link</a>',
        '<div onclick="steal()">Click</div>',
      ];

      for (const payload of vectors) {
        const html = renderSafeMarkdown(payload);
        expect(html.toLowerCase()).not.toContain('<script');
        expect(html.toLowerCase()).not.toContain('<iframe');
        expect(html.toLowerCase()).not.toContain('<svg');
        expect(html.toLowerCase()).not.toContain('<img');
        expect(html.toLowerCase()).not.toContain('onerror');
        expect(html.toLowerCase()).not.toContain('onload');
        expect(html.toLowerCase()).not.toContain('onclick');
        expect(html.toLowerCase()).not.toContain('javascript:');
        expect(html.toLowerCase()).not.toContain('data:text/html');
      }
    });

    it('renders ordinary Markdown formatting, safe HTTPS links, lists, and fenced code blocks', () => {
      const md = [
        '# N1 Heading',
        '',
        'A paragraph with **bold** and *italic* plus [Safe Link](https://n1.dev).',
        '',
        '- Item 1',
        '- Item 2',
        '',
        '```ts',
        'const ok = true;',
        '```',
      ].join('\n');

      const html = renderSafeMarkdown(md);
      expect(html).toContain('<h1>N1 Heading</h1>');
      expect(html).toContain('<strong>bold</strong>');
      expect(html).toContain('<em>italic</em>');
      expect(html).toContain('href="https://n1.dev"');
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).toContain('<li>Item 1</li>');
      expect(html).toContain('<pre>');
      expect(html).toContain('const ok = true;');
    });
  });

  describe('Regex Tester Zero-Width & Unicode Safety', () => {
    it('evaluates zero-width assertions (a*, ^, $, \\b) cleanly without hanging', () => {
      const resAStar = runRegexSafelySync('a*', 'g', 'aba');
      expect(resAStar.error).toBeNull();
      expect(resAStar.matches.length).toBeGreaterThanOrEqual(3);

      const resBoundary = runRegexSafelySync('\\b', 'g', 'hi n1');
      expect(resBoundary.error).toBeNull();
      expect(resBoundary.matches.length).toBe(4);
      expect(resBoundary.matches.every(m => m.match === '')).toBe(true);
    });

    it('supports Unicode surrogate pairs, sticky flag, invalid syntax errors, and match caps', () => {
      const unicodeZeroWidth = runRegexSafelySync('(?=)', 'gu', 'A🚀B');
      expect(unicodeZeroWidth.error).toBeNull();
      expect(unicodeZeroWidth.matches.map(m => m.index)).toEqual([0, 1, 3, 4]);

      const sticky = runRegexSafelySync('\\d+', 'y', 'abc 123');
      expect(sticky.error).toBeNull();
      expect(sticky.matches).toHaveLength(0);

      const invalid = runRegexSafelySync('[unclosed', 'g', 'abc');
      expect(invalid.error).toBeTruthy();

      const capped = runRegexSafelySync('x', 'g', 'x'.repeat(1500), 100);
      expect(capped.truncated).toBe(true);
      expect(capped.matches).toHaveLength(100);
    });
  });

  describe('Real Cron Parser (cron-parser + cronstrue)', () => {
    it('computes accurate deterministic schedules in UTC and handles Daylight Saving transitions', () => {
      // Friday March 6, 2026 00:00:00Z -> America/New_York springs forward Sun March 8, 2026
      const dstEval = evaluateCronExpression('0 12 * * 1-5', {
        timezone: 'America/New_York',
        count: 5,
        referenceDate: new Date('2026-03-06T00:00:00.000Z'),
      });
      expect(dstEval.isValid).toBe(true);
      expect(dstEval.error).toBeNull();
      expect(dstEval.fieldCount).toBe(5);
      expect(dstEval.description).toMatch(/12:00 PM.*Monday through Friday/i);
      expect(dstEval.nextRuns).toHaveLength(5);
      // March 6 12:00 EST == 17:00Z; March 9 12:00 EDT == 16:00Z
      expect(dstEval.nextRuns[0]!.isoUtc).toBe('2026-03-06T17:00:00.000Z');
      expect(dstEval.nextRuns[1]!.isoUtc).toBe('2026-03-09T16:00:00.000Z');
    });

    it('supports 6-field seconds cron and rejects unsupported Quartz/macro dialects cleanly', () => {
      const sixField = evaluateCronExpression('*/30 * * * * *', {
        timezone: 'UTC',
        count: 3,
        referenceDate: new Date('2026-01-01T00:00:00.000Z'),
      });
      expect(sixField.isValid).toBe(true);
      expect(sixField.fieldCount).toBe(6);
      expect(sixField.nextRuns.map(r => r.isoUtc)).toEqual([
        '2026-01-01T00:00:30.000Z',
        '2026-01-01T00:01:00.000Z',
        '2026-01-01T00:01:30.000Z',
      ]);

      expect(evaluateCronExpression('0 0 ? * MON').isValid).toBe(false);
      expect(evaluateCronExpression('@daily').isValid).toBe(false);
      expect(evaluateCronExpression('* * *').isValid).toBe(false);
    });
  });

  describe('PDF Builder Integrity (pdf-lib + Independent Inspection)', () => {
    it('preserves real XObject natural image dimensions independently from A4/Letter page sizes & orientation', async () => {
      const wideImg = createSolidPng(1200, 600); // 2:1 landscape
      const tallImg = createSolidPng(500, 1000); // 1:2 portrait

      const a4AutoBytes = await buildPdfFromImages(
        [
          { bytes: wideImg, mimeType: 'image/png', name: 'wide.png' },
          { bytes: tallImg, mimeType: 'image/png', name: 'tall.png' },
        ],
        { pageSize: 'a4', orientation: 'auto', marginPt: 24 }
      );

      // Parse independently using pdf-lib loader
      const parsedA4 = await PDFDocument.load(a4AutoBytes);
      expect(parsedA4.getPageCount()).toBe(2);

      const page1 = parsedA4.getPage(0);
      const page2 = parsedA4.getPage(1);
      // Auto orientation selects landscape A4 (841.89 x 595.28) for wide and portrait A4 for tall
      expect(Math.round(page1.getWidth())).toBe(842);
      expect(Math.round(page1.getHeight())).toBe(595);
      expect(Math.round(page2.getWidth())).toBe(595);
      expect(Math.round(page2.getHeight())).toBe(842);

      // Verify XObject intrinsic pixel dimensions remain 1200x600 and 500x1000 (not overwritten by 595x842!)
      const res1 = page1.node.Resources();
      const xObjs1 = res1?.lookup(PDFName.of('XObject'), PDFDict);
      const xRef1 = xObjs1?.entries()[0]?.[1];
      const streamObj1 = xRef1 ? parsedA4.context.lookup(xRef1) : undefined;
      const dict1 = (streamObj1 as { dict?: PDFDict } | undefined)?.dict;
      const xObjWidth1 = (dict1?.get(PDFName.of('Width')) as PDFNumber | undefined)?.asNumber();
      const xObjHeight1 = (dict1?.get(PDFName.of('Height')) as PDFNumber | undefined)?.asNumber();
      expect(xObjWidth1).toBe(1200);
      expect(xObjHeight1).toBe(600);

      // Fit mode produces exact natural dimensions
      const fitBytes = await buildPdfFromImages([{ bytes: wideImg, mimeType: 'image/png' }], {
        pageSize: 'fit',
        orientation: 'auto',
      });
      const parsedFit = await PDFDocument.load(fitBytes);
      expect(parsedFit.getPage(0).getWidth()).toBe(1200);
      expect(parsedFit.getPage(0).getHeight()).toBe(600);
    });

    it('rejects malformed/corrupted non-image payloads instead of writing corrupt PDF', async () => {
      await expect(
        buildPdfFromImages(
          [{ bytes: new Uint8Array([0x01, 0x02, 0x03]), name: 'corrupt.jpg' }],
          { pageSize: 'a4', orientation: 'portrait' }
        )
      ).rejects.toThrow(/Unsupported image format/);
    });
  });

  describe('Study Board SVG Export & Environment URL Resolution', () => {
    it('exports freehand strokes, highlighters, arrows, and XML-escaped text accurately', () => {
      const svg = buildBoardSvgString(
        [
          {
            id: 's1',
            type: 'stroke',
            x: 10,
            y: 20,
            width: 40,
            height: 30,
            points: [
              { x: 0, y: 0 },
              { x: 40, y: 30 },
            ],
            color: '#00f0ff',
            strokeWidth: 4,
            isHighlighter: true,
            zIndex: 1,
            updatedAt: 1,
          },
          {
            id: 'a1',
            type: 'arrow',
            x: 0,
            y: 0,
            width: 100,
            height: 0,
            color: '#f43f5e',
            strokeWidth: 2,
            zIndex: 2,
            updatedAt: 2,
          },
          {
            id: 't1',
            type: 'text',
            x: 50,
            y: 50,
            width: 100,
            height: 30,
            content: '<script>safe</script>',
            color: '#ffffff',
            strokeWidth: 2,
            zIndex: 3,
            updatedAt: 3,
          },
        ],
        'Phase01Board'
      );

      expect(svg).toContain('<path d="M 70 80 L 110 110"');
      expect(svg).toContain('opacity="0.4"');
      expect(svg).toContain('<polygon points=');
      expect(svg).toContain('&lt;script&gt;safe&lt;/script&gt;');
      expect(svg).not.toContain('<script>safe');
    });

    it('resolves monorepo local and hosted API/WS URLs deterministically', () => {
      expect(resolvePublicApiUrl('http://localhost:5000', 'localhost')).toBe('http://localhost:5000');
      expect(resolvePublicApiUrl('http://127.0.0.1:5001', 'localhost')).toBe('http://127.0.0.1:5001');
      expect(resolvePublicApiUrl('http://localhost:5000', 'n1-pi-eight.vercel.app')).toBe(
        'https://n1-api.onrender.com'
      );
      expect(resolvePublicWsUrl('/ws/board', 'http://localhost:5000', 'localhost')).toBe(
        'ws://localhost:5000/ws/board'
      );
      expect(resolvePublicWsUrl('/ws/duel', 'https://n1-api.onrender.com', 'n1-pi-eight.vercel.app')).toBe(
        'wss://n1-api.onrender.com/ws/duel'
      );
    });
  });
});
