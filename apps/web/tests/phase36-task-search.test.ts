import { describe, expect, it } from 'vitest';
import { searchDestinations } from '../src/lib/search/task-search';

describe('Phase 36 — Unified task-aware search', () => {
  const cases: Array<{ query: string; expectedHref: string; label: string }> = [
    { query: 'image compressor', expectedHref: '/tools/image-compressor', label: 'exact tool name' },
    { query: 'compress image', expectedHref: '/tools/image-compressor', label: 'reversed verb/noun' },
    { query: 'reduce image size', expectedHref: '/tools/image-compressor', label: 'natural size phrase' },
    { query: 'photo to pdf', expectedHref: '/tools/jpg-to-pdf', label: 'photo synonym' },
    { query: 'png to pdf', expectedHref: '/tools/jpg-to-pdf', label: 'png format phrase' },
    { query: 'jpg to pdf', expectedHref: '/tools/jpg-to-pdf', label: 'jpg format phrase' },
    { query: 'merge pdf', expectedHref: '/studio/pdf?mode=merge', label: 'direct PDF merge link' },
    { query: 'resize photo', expectedHref: '/tools/image-resizer', label: 'resize photo' },
    { query: 'ocr', expectedHref: '/studio/ocr', label: 'OCR acronym' },
    { query: 'extract text', expectedHref: '/studio/ocr', label: 'extract text finds OCR first' },
    { query: 'make qr code', expectedHref: '/tools/qr-code-generator', label: 'QR phrase' },
    { query: 'video', expectedHref: '/studio/media', label: 'video finds Media Studio' },
    { query: '  JSON  ', expectedHref: '/tools/json-formatter', label: 'trimmed uppercase JSON' },
    { query: 'SQL', expectedHref: '/tools/sql-formatter', label: 'exact SQL term' },
    { query: 'EMI', expectedHref: '/tools/emi-calculator', label: 'exact EMI term' },
  ];

  for (const tc of cases) {
    it(`routes "${tc.query}" (${tc.label}) -> ${tc.expectedHref}`, () => {
      const results = searchDestinations(tc.query);
      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.href).toBe(tc.expectedHref);
    });
  }

  it('distinguishes OCR vs embedded PDF text for "extract text"', () => {
    const hrefs = searchDestinations('extract text').slice(0, 3).map(r => r.href);
    expect(hrefs).toContain('/studio/ocr');
    expect(hrefs).toContain('/studio/pdf?mode=extract-text');
  });

  it('returns empty array for unknown query', () => {
    expect(searchDestinations('zzznonexistenttoolxyz')).toEqual([]);
  });

  it('filters by category when requested', () => {
    const filtered = searchDestinations('compress image', { category: 'developer' });
    expect(filtered).toEqual([]);
    const all = searchDestinations('compress image');
    expect(all.length).toBeGreaterThan(0);
  });
});
