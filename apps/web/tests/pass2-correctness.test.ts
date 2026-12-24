import { describe, expect, it } from 'vitest';
import { PDFDocument, PageSizes, degrees } from 'pdf-lib';
import initSqlJs from 'sql.js';
import path from 'node:path';
import fs from 'node:fs';
import { formatSqlSafely } from '../src/lib/sql-formatter';
import { cleanTextMultilingual } from '../src/lib/text-and-time';
import { computeLineDiff, computeStructuredLineDiff } from '../src/lib/developer-studio/utilities-engine';
import { runRegexSafelySync } from '../src/lib/regex-runner';
import { HTTP_STATUS_CODES } from '../src/lib/http-statuses';
import { DEFAULT_SAMPLE_SQL_SCHEMA } from '../src/lib/developer-studio/sqlite-client';
import {
  exportEditedPdfDocument,
  getEffectivePageGeometry,
  mapVisualPointToRaw,
  normalizePdfRotation,
} from '../src/lib/pdf-studio/processor';
import { inspectPdfSafetyAndStructure, parseSplitGroupsExpression } from '../src/lib/pdf-studio/safety';
import type { PdfPagePlanItem } from '../src/lib/pdf-studio/types';

describe('N1-01: SQL Formatter safety & preservation', () => {
  it('preserves quoted literals and line-comment boundaries for the audit reproducer', () => {
    const input = `select 'bread and butter' as title -- from a comment\nfrom items;`;
    const res = formatSqlSafely(input);
    expect(res.ok).toBe(true);
    expect(res.formatted).toContain("'bread and butter'");
    expect(res.formatted).toContain('-- from a comment\nFROM items;');
    expect(res.formatted).not.toContain('AND  butter');
    expect(res.formatted).not.toContain('FROM  a comment');
    // Idempotency
    expect(formatSqlSafely(res.formatted).formatted).toBe(res.formatted);
  });

  it('preserves keywords inside strings, doubled quotes, quoted identifiers, and block comments', () => {
    const sql1 = `select 'select from where and or' as label;`;
    const r1 = formatSqlSafely(sql1);
    expect(r1.ok).toBe(true);
    expect(r1.formatted).toContain("'select from where and or'");

    const sql2 = `select 'It''s working' as message;`;
    const r2 = formatSqlSafely(sql2);
    expect(r2.ok).toBe(true);
    expect(r2.formatted).toContain("'It''s working'");

    const sql3 = `SELECT "order", "select" FROM "user";`;
    const r3 = formatSqlSafely(sql3);
    expect(r3.ok).toBe(true);
    expect(r3.formatted).toContain('"order"');
    expect(r3.formatted).toContain('"select"');
    expect(r3.formatted).toContain('"user"');

    const sql4 = `/* SELECT FROM WHERE */\nselect * from products where price > 100;`;
    const r4 = formatSqlSafely(sql4);
    expect(r4.ok).toBe(true);
    expect(r4.formatted).toContain('/* SELECT FROM WHERE */');
    expect(r4.formatted).toContain('SELECT *');
    expect(r4.formatted).toContain('FROM products');
    expect(r4.formatted).toContain('WHERE price > 100;');
  });

  it('handles CTEs, JOINs, subqueries, CASE, placeholders, and dollar quotes idempotently', () => {
    const sql =
      "with cte as (select id, case when total > 100 then 'high' else 'low' end as tier from orders where note = $$select from where$$ and user_id = $1 and tenant = :tenant) select u.name, c.tier from users u left join cte c on u.id = c.id where u.active = true and u.age between 18 and 65;";
    const r1 = formatSqlSafely(sql);
    expect(r1.ok).toBe(true);
    expect(r1.formatted).toContain('$$select from where$$');
    expect(r1.formatted).toContain('$1');
    expect(r1.formatted).toContain(':tenant');
    expect(r1.formatted).toContain('LEFT JOIN cte');
    expect(r1.formatted).toContain('BETWEEN 18 AND 65');
    expect(formatSqlSafely(r1.formatted).formatted).toBe(r1.formatted);
  });

  it('refuses to corrupt unterminated literals, block comments, or unbalanced parentheses', () => {
    expect(formatSqlSafely("SELECT 'unclosed").ok).toBe(false);
    expect(formatSqlSafely('SELECT "unclosed').ok).toBe(false);
    expect(formatSqlSafely('/* unclosed comment SELECT 1').ok).toBe(false);
    expect(formatSqlSafely('SELECT (1 + 2').ok).toBe(false);
    expect(formatSqlSafely('SELECT 1 + 2)').ok).toBe(false);
  });
});

describe('N1-06: PDF rotation, intrinsic metadata & orientation round-trip', () => {
  it('computes effective geometry accurately without double rotation', () => {
    const portraitA4Rotated = {
      widthPt: 595.28,
      heightPt: 841.89,
      intrinsicRotationDeg: 90 as const,
      addedRotationDeg: 0 as const,
    };
    const g1 = getEffectivePageGeometry(portraitA4Rotated);
    expect(g1.totalRotationDeg).toBe(90);
    expect(g1.orientation).toBe('landscape');
    expect(g1.widthPt).toBe(841.89);
    expect(g1.heightPt).toBe(595.28);

    // Adding +90° pending rotation on an already-90° page returns it to portrait 180°
    const g2 = getEffectivePageGeometry({ ...portraitA4Rotated, addedRotationDeg: 90 });
    expect(g2.totalRotationDeg).toBe(180);
    expect(g2.orientation).toBe('portrait');
    expect(g2.widthPt).toBe(595.28);
    expect(g2.heightPt).toBe(841.89);

    // Adding +270° returns to 0° portrait
    const g3 = getEffectivePageGeometry({ ...portraitA4Rotated, addedRotationDeg: 270 });
    expect(g3.totalRotationDeg).toBe(0);
    expect(g3.orientation).toBe('portrait');
  });

  it('preserves rotation on blank Letter pages and source pages across export -> inspect -> reimport', async () => {
    const src = await PDFDocument.create();
    const p0 = src.addPage(PageSizes.A4); // 595.28 x 841.89 portrait
    p0.drawText('Hello A4', { x: 40, y: 700, size: 16 });
    const p1 = src.addPage([842, 595]); // landscape
    p1.setRotation(degrees(90)); // intrinsically rotated to portrait
    const srcBytes = await src.save();

    const plan: PdfPagePlanItem[] = [
      {
        id: 'pg1',
        kind: 'source-page',
        sourceDocId: 'd1',
        sourceName: 'src.pdf',
        sourcePageIndex: 0,
        sourcePageNumber: 1,
        widthPt: PageSizes.A4[0],
        heightPt: PageSizes.A4[1],
        intrinsicRotationDeg: 0,
        addedRotationDeg: 90,
        selected: true,
      },
      {
        id: 'pg2',
        kind: 'source-page',
        sourceDocId: 'd1',
        sourceName: 'src.pdf',
        sourcePageIndex: 1,
        sourcePageNumber: 2,
        widthPt: 842,
        heightPt: 595,
        intrinsicRotationDeg: 90,
        addedRotationDeg: 0,
        selected: true,
      },
      {
        id: 'pg3',
        kind: 'blank',
        sourceName: 'Blank Page',
        sourcePageIndex: 0,
        sourcePageNumber: 1,
        widthPt: PageSizes.Letter[0],
        heightPt: PageSizes.Letter[1],
        intrinsicRotationDeg: 0,
        addedRotationDeg: 90,
        selected: true,
      },
    ];

    const exported = await exportEditedPdfDocument({
      sourceBytesById: new Map([['d1', srcBytes]]),
      plan,
      annotations: [
        {
          id: 'a1',
          targetPageId: 'pg1',
          kind: 'text',
          x: 0.1,
          y: 0.1,
          width: 0.4,
          height: 0.1,
          colorHex: '#000000',
          opacity: 1,
          text: 'Rotated Note',
          fontSizePt: 14,
        },
      ],
      pageNumbers: {
        enabled: true,
        position: 'bottom-center',
        format: 'n-of-total',
        startAt: 1,
        fontSizePt: 10,
        colorHex: '#333333',
        opacity: 1,
        pageRangeExpr: 'all',
      },
      headerFooter: {
        enabled: true,
        headerText: 'Header Test',
        footerText: 'Footer Test',
        fontSizePt: 9,
        colorHex: '#444444',
        opacity: 1,
        pageRangeExpr: 'all',
      },
      watermark: {
        enabled: true,
        kind: 'text',
        text: 'DRAFT',
        fontSizePt: 36,
        colorHex: '#888888',
        opacity: 0.25,
        rotationDeg: -35,
        tiled: false,
        scalePct: 24,
        pageRangeExpr: 'all',
      },
      metadata: {
        fields: { title: 'T', author: 'A', subject: '', keywords: '', creator: '', producer: '' },
        stripAll: true,
        updateOnExport: false,
      },
    });

    expect(exported.pageCount).toBe(3);

    // Independently inspect exported bytes with inspectPdfSafetyAndStructure + PDFDocument.load
    const inspected = await inspectPdfSafetyAndStructure(exported.bytes, 'out.pdf');
    expect(inspected.pageDimensionsPt).toHaveLength(3);
    expect(inspected.safety.metadata.title).toBe('');
    expect(inspected.safety.metadata.author).toBe('');

    const g1 = getEffectivePageGeometry({
      widthPt: inspected.pageDimensionsPt[0]!.widthPt,
      heightPt: inspected.pageDimensionsPt[0]!.heightPt,
      intrinsicRotationDeg: normalizePdfRotation(inspected.pageDimensionsPt[0]!.rotationDeg),
      addedRotationDeg: 0,
    });
    expect(g1.totalRotationDeg).toBe(90);
    expect(g1.orientation).toBe('landscape');

    const g2 = getEffectivePageGeometry({
      widthPt: inspected.pageDimensionsPt[1]!.widthPt,
      heightPt: inspected.pageDimensionsPt[1]!.heightPt,
      intrinsicRotationDeg: normalizePdfRotation(inspected.pageDimensionsPt[1]!.rotationDeg),
      addedRotationDeg: 0,
    });
    expect(g2.totalRotationDeg).toBe(90);
    expect(g2.orientation).toBe('portrait');

    const g3 = getEffectivePageGeometry({
      widthPt: inspected.pageDimensionsPt[2]!.widthPt,
      heightPt: inspected.pageDimensionsPt[2]!.heightPt,
      intrinsicRotationDeg: normalizePdfRotation(inspected.pageDimensionsPt[2]!.rotationDeg),
      addedRotationDeg: 0,
    });
    expect(g3.totalRotationDeg).toBe(90);
    expect(g3.orientation).toBe('landscape');

    // Split range sanity check
    const split = parseSplitGroupsExpression('1-2; 3', 3);
    expect(split.valid).toBe(true);
    expect(split.groups).toEqual([[0, 1], [2]]);
  });

  it('maps visual points correctly across 0/90/180/270 degrees', () => {
    expect(mapVisualPointToRaw(10, 20, 600, 800, 0)).toEqual({ x: 10, y: 780 });
    expect(mapVisualPointToRaw(10, 20, 600, 800, 90)).toEqual({ x: 20, y: 10 });
    expect(mapVisualPointToRaw(10, 20, 600, 800, 180)).toEqual({ x: 590, y: 20 });
    expect(mapVisualPointToRaw(10, 20, 600, 800, 270)).toEqual({ x: 580, y: 790 });
  });
});

describe('N1-08: Sequence-aware Text Diff', () => {
  it('detects single leading insertion with 1 addition, 0 removals, 3 unchanged', () => {
    const res = computeStructuredLineDiff('A\nB\nC', 'X\nA\nB\nC');
    expect(res.addedLines).toBe(1);
    expect(res.removedLines).toBe(0);
    expect(res.unchangedLines).toBe(3);
    expect(res.rows[0]).toMatchObject({ type: 'added', text: 'X', modNum: 1 });
    expect(res.rows[1]).toMatchObject({ type: 'same', text: 'A', origNum: 1, modNum: 2 });
  });

  it('handles middle deletions, repeats, blank lines, CRLF, Unicode, and empty inputs', () => {
    const del = computeStructuredLineDiff('A\nB\nC\nA', 'A\nC\nA');
    expect(del.addedLines).toBe(0);
    expect(del.removedLines).toBe(1);
    expect(del.unchangedLines).toBe(3);

    const crlf = computeLineDiff('One\r\nTwo', 'One\nTwo');
    expect(crlf.addedLines).toBe(0);
    expect(crlf.removedLines).toBe(0);
    expect(crlf.unchangedLines).toBe(2);

    const empty = computeStructuredLineDiff('', '');
    expect(empty.addedLines).toBe(0);
    expect(empty.removedLines).toBe(0);
    expect(empty.unchangedLines).toBe(0);

    const uni = computeStructuredLineDiff('नमस्ते\nHello', 'नमस्ते\n👋\nHello');
    expect(uni.addedLines).toBe(1);
    expect(uni.removedLines).toBe(0);
    expect(uni.unchangedLines).toBe(2);
  });
});

describe('N1-09: SQLite per-execution total_changes() delta statistics', () => {
  it('reports 0 modified rows for SELECT after sample seed, inserts, updates, and deletes', async () => {
    const wasmPath = path.resolve(__dirname, '../public/workers/sql-wasm.wasm');
    const wasmBuf = fs.readFileSync(wasmPath);
    const wasmBinary = wasmBuf.buffer.slice(wasmBuf.byteOffset, wasmBuf.byteOffset + wasmBuf.byteLength);
    const SQL = await initSqlJs({ wasmBinary });
    const db = new SQL.Database();

    const execWithDelta = (sql: string) => {
      const before = Number(db.exec('SELECT total_changes();')[0]?.values[0]?.[0] ?? 0);
      const results = db.exec(sql);
      const after = Number(db.exec('SELECT total_changes();')[0]?.values[0]?.[0] ?? before);
      return { results, rowsModified: Math.max(0, after - before) };
    };

    try {
      // Initial sample seed inserts 5 rows
      const seed = execWithDelta(DEFAULT_SAMPLE_SQL_SCHEMA);
      expect(seed.rowsModified).toBe(5);
      expect(seed.results[0]?.values).toHaveLength(5);

      // Re-running sample seed is idempotent -> 0 new rows modified
      const reseed = execWithDelta(DEFAULT_SAMPLE_SQL_SCHEMA);
      expect(reseed.rowsModified).toBe(0);

      // Read-only SELECT returns 0 modified rows (never stale 5!)
      const sel1 = execWithDelta('SELECT 42 AS answer;');
      expect(sel1.rowsModified).toBe(0);
      expect(sel1.results[0]?.values[0]?.[0]).toBe(42);

      // INSERT 2 rows -> 2, followed by SELECT -> 0
      const ins = execWithDelta(
        "INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('t1','dev',1,1.0),('t2','dev',1,2.0);"
      );
      expect(ins.rowsModified).toBe(2);
      expect(execWithDelta('SELECT COUNT(*) FROM tools_catalog;').rowsModified).toBe(0);

      // UPDATE 2 rows -> 2, followed by SELECT -> 0
      const upd = execWithDelta("UPDATE tools_catalog SET avg_latency_ms = 5.0 WHERE category = 'dev';");
      expect(upd.rowsModified).toBe(2);
      expect(execWithDelta('SELECT * FROM tools_catalog;').rowsModified).toBe(0);

      // DELETE 2 rows -> 2, followed by two consecutive SELECTs -> 0, 0
      const del = execWithDelta("DELETE FROM tools_catalog WHERE category = 'dev';");
      expect(del.rowsModified).toBe(2);
      expect(execWithDelta('SELECT * FROM tools_catalog;').rowsModified).toBe(0);
      expect(execWithDelta("SELECT * FROM tools_catalog WHERE slug = 'nonexistent';").rowsModified).toBe(0);

      // Invalid SQL throws, next valid SELECT still reports 0
      expect(() => execWithDelta('SELEC broken;')).toThrow();
      expect(execWithDelta('SELECT 1;').rowsModified).toBe(0);
    } finally {
      db.close();
    }
  });
});

describe('N1-10: Text Cleaner HTML boundaries & safe options', () => {
  const allOff = {
    stripHtml: false,
    normalizeSpaces: false,
    removeBlankLines: false,
    removeEmojis: false,
    straightQuotes: false,
  };

  it('preserves paragraph, <br>, list, and inline spacing boundaries', () => {
    expect(cleanTextMultilingual('<p>One</p><p>Two</p>', { ...allOff, stripHtml: true })).toBe(
      'One\n\nTwo'
    );
    expect(
      cleanTextMultilingual('<p>One</p><p>Two</p>', { ...allOff, stripHtml: true, removeBlankLines: true })
    ).toBe('One\nTwo');
    expect(cleanTextMultilingual('Hello<br>World', { ...allOff, stripHtml: true })).toBe(
      'Hello\nWorld'
    );
    expect(cleanTextMultilingual('<b>Hello</b> <i>World</i>', { ...allOff, stripHtml: true })).toBe(
      'Hello World'
    );
    expect(
      cleanTextMultilingual('<ul><li>First</li><li>Second</li></ul>', {
        ...allOff,
        stripHtml: true,
        removeBlankLines: true,
      })
    ).toBe('First\nSecond');
  });

  it('decodes entities once, strips script/style, and preserves Unicode', () => {
    expect(cleanTextMultilingual('&lt;div&gt; &amp;lt;b&amp;gt;', { ...allOff, stripHtml: true })).toBe(
      '<div> &lt;b&gt;'
    );
    expect(
      cleanTextMultilingual('<script>alert(1)</script><p>Safe नमस्ते నమస్కారం</p>', {
        ...allOff,
        stripHtml: true,
      })
    ).toBe('Safe नमस्ते నమస్కారం');
    expect(cleanTextMultilingual('“Smart” ‘quotes’', { ...allOff, straightQuotes: true })).toBe(
      '"Smart" \'quotes\''
    );
    expect(cleanTextMultilingual('Hi 😊🔥', { ...allOff, removeEmojis: true, normalizeSpaces: true })).toBe(
      'Hi'
    );
  });
});

describe('N1-11: Regex Tester capture groups & safety', () => {
  it('extracts numbered capture groups and metadata for the audit reproducer', () => {
    const res = runRegexSafelySync('([a-z]+)@([a-z.]+)', 'g', 'foo@bar.com');
    expect(res.error).toBeNull();
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0]).toMatchObject({
      match: 'foo@bar.com',
      index: 0,
      length: 11,
      captures: ['foo', 'bar.com'],
    });
  });

  it('extracts named groups and distinguishes unmatched optional groups from empty strings', () => {
    const named = runRegexSafelySync('(?<user>[a-z]+)@(?<domain>[a-z.]+)', '', 'foo@bar.com');
    expect(named.matches[0]?.groups).toEqual({ user: 'foo', domain: 'bar.com' });

    const opt = runRegexSafelySync('(a)(b)?(c*)(d)', '', 'ad');
    expect(opt.matches[0]?.captures).toEqual(['a', undefined, '', 'd']);

    const zeroWidth = runRegexSafelySync('^|$|(?=a)', 'g', 'aba');
    expect(zeroWidth.error).toBeNull();
    expect(zeroWidth.matches.length).toBeGreaterThan(0);

    const invalid = runRegexSafelySync('[unclosed', 'g', 'abc');
    expect(invalid.error).toBeTruthy();
  });
});

describe('N1-12: HTTP Status Code Registry completeness', () => {
  it('includes all required codes across 1xx-5xx with zero duplicates', () => {
    const required = [
      100, 101, 103, 104, 200, 201, 204, 206, 207, 301, 302, 304, 307, 308, 400, 401, 403, 404, 405, 409,
      413, 415, 418, 422, 429, 451, 500, 501, 502, 503, 504, 507, 511,
    ];
    const codes = HTTP_STATUS_CODES.map(e => e.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.length).toBe(64);
    for (const c of required) {
      expect(codes).toContain(c);
    }
    expect(HTTP_STATUS_CODES.find(e => e.code === 104)?.status).toBe('provisional');
    expect(HTTP_STATUS_CODES.find(e => e.code === 418)?.status).toBe('reserved');
    expect(HTTP_STATUS_CODES.find(e => e.code === 418)?.name).toBe('(Unused)');
    expect(HTTP_STATUS_CODES.find(e => e.code === 306)?.status).toBe('reserved');
    expect(HTTP_STATUS_CODES.find(e => e.code === 305)?.status).toBe('deprecated');
    expect(HTTP_STATUS_CODES.find(e => e.code === 510)?.status).toBe('deprecated');
  });
});
