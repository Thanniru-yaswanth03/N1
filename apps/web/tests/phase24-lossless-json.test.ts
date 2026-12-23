import { describe, expect, it } from 'vitest';
import {
  analyzeJsonLossless,
  convertStructuredData,
  explainLossyJsonBlockReason,
  extractNonWhitespaceJsonTokens,
  formatJsonLossless,
  formatJsonText,
} from '../src/lib/developer-studio/data-engine';
import { runHeavyJsonDiffInBlobWorker } from '../src/lib/developer-studio/data-worker';

describe('Phase 24 — Lossless JSON Validation & Formatting', () => {
  it('preserves integers > Number.MAX_SAFE_INTEGER (9007199254740993) across 2-space, 4-space, minify, and worker paths', async () => {
    const src = '{"id":9007199254740993,"item":"N1"}';
    const b2 = formatJsonText(src, 2);
    const b4 = formatJsonText(src, 4);
    const min = formatJsonText(b2, 'minify');

    expect(b2).toBe('{\n  "id": 9007199254740993,\n  "item": "N1"\n}');
    expect(b4).toContain('9007199254740993');
    expect(min).toBe(src);
    expect(extractNonWhitespaceJsonTokens(b2)).toEqual(extractNonWhitespaceJsonTokens(src));
    expect(extractNonWhitespaceJsonTokens(min)).toEqual(extractNonWhitespaceJsonTokens(src));

    // Also verify Flow / DataStudio JSON->JSON transform path and DataWorker path
    expect(convertStructuredData(src, 'json', 'json')).toBe(b2);
    const largePad = `"${'x'.repeat(185_000)}"`;
    const largePayload = `{"id":9007199254740993,"pad":${largePad}}`;
    const workerOut = String(
      await runHeavyJsonDiffInBlobWorker({ mode: 'json-format', primary: largePayload }).promise
    );
    expect(workerOut).toContain('9007199254740993');
  });

  it('preserves 1e400, duplicate members, -0, 1.2300, huge integers, and numeric-looking keys out of order', () => {
    const samples = [
      '{"a":1e400,"x":1,"x":2}',
      '{"negZero":-0,"trailing":1.2300,"giant":123456789012345678901234567890}',
      '{"10":"ten","2":"two","1":"one","01-str":"spaces   inside \\"quoted\\" text\\u0020"}',
      '{"multilingual":"హలో ప్రపంచం नमस्ते दुनिया 🚀","nested":[[[{"deep":true}]]]}',
    ];

    for (const sample of samples) {
      const f2 = formatJsonLossless(sample, 2);
      const min = formatJsonLossless(f2.formatted, 'minify');
      expect(f2.ok).toBe(true);
      expect(min.ok).toBe(true);
      expect(extractNonWhitespaceJsonTokens(f2.formatted)).toEqual(
        extractNonWhitespaceJsonTokens(sample)
      );
      expect(extractNonWhitespaceJsonTokens(min.formatted)).toEqual(
        extractNonWhitespaceJsonTokens(sample)
      );
    }

    // Specific assertions: duplicate x kept + warned, 1e400 not turned into null, key order preserved
    const dupRes = formatJsonLossless('{"a":1e400,"x":1,"x":2}', 2);
    expect(dupRes.formatted).toContain('"a": 1e400');
    expect(dupRes.formatted.match(/"x":/g)?.length).toBe(2);
    expect(dupRes.duplicateWarnings.length).toBe(1);
    expect(dupRes.duplicateWarnings[0]?.key).toBe('x');

    const orderRes = formatJsonLossless('{"10":"a","2":"b","1":"c"}', 'minify');
    expect(orderRes.formatted).toBe('{"10":"a","2":"b","1":"c"}');
  });

  it('rejects malformed JSON cleanly without returning stale formatted output', () => {
    const malformed = [
      '',
      '   ',
      '{"id":01}',
      '{"a":+1}',
      '{"a":NaN}',
      '{"a":[1,2,]}',
      '{"a":"unterminated',
      '{"a":"bad\nescape"}',
      '{"a":"bad\\x20"}',
      '{"a":1} trailing',
    ];
    for (const bad of malformed) {
      const res = formatJsonLossless(bad, 2);
      expect(res.ok).toBe(false);
      expect(res.formatted).toBe('');
      expect(res.error?.message).toBeTruthy();
    }
  });

  it('blocks lossy JSON -> YAML/TOML/CSV conversions cleanly when precision or duplicate keys would be lost', () => {
    const unsafeInt = '{"id":9007199254740993,"item":"N1"}';
    const overflow = '{"a":1e400,"x":1,"x":2}';

    expect(explainLossyJsonBlockReason(unsafeInt)).toMatch(/9007199254740993/);
    expect(explainLossyJsonBlockReason(overflow)).toMatch(/1e400|Duplicate key/);
    expect(() => convertStructuredData(unsafeInt, 'json', 'yaml')).toThrow(/Blocked to preserve exact values/);
    expect(() => convertStructuredData(overflow, 'json', 'csv')).toThrow(/Blocked to preserve exact values/);

    const normal = analyzeJsonLossless('{"id":42,"item":"N1"}');
    expect(normal.ok).toBe(true);
    expect(normal.precisionHazards).toEqual([]);
  });

  it('handles deeply nested JSON structures (500 levels) iteratively without stack overflow', () => {
    const depth = 500;
    const deep = `${'['.repeat(depth)}9007199254740993${']'.repeat(depth)}`;
    const min = formatJsonText(deep, 'minify');
    expect(min).toBe(deep);
  });
});
