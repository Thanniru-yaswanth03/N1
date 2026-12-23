import { describe, expect, it } from 'vitest';
import {
  EXPIRY_PRESETS,
  MAX_MAX_VIEWS,
  MIN_MAX_VIEWS,
  parseStrictDropViewLimit,
  resolveEffectiveDropLimits,
} from '@n1/shared';
import { DropCreateInputSchema } from '@n1/validation';
import { evaluateDropAccess } from '../src/lib/drop-rules';

describe('Phase 28 — Drop limits, Burn normalization, and summary parity', () => {
  it('validates custom view limits strictly for 0, 1, 2.5, 100, and 101', () => {
    expect(MIN_MAX_VIEWS).toBe(1);
    expect(MAX_MAX_VIEWS).toBe(100);
    expect(EXPIRY_PRESETS).toEqual(['15m', '1h', '6h', '24h', '7d']);

    expect(parseStrictDropViewLimit('0').ok).toBe(false);
    expect(parseStrictDropViewLimit('2.5').ok).toBe(false);
    expect(parseStrictDropViewLimit('101').ok).toBe(false);
    expect(parseStrictDropViewLimit('-1').ok).toBe(false);
    expect(parseStrictDropViewLimit('1e2').ok).toBe(false);
    expect(parseStrictDropViewLimit('abc').ok).toBe(false);

    expect(parseStrictDropViewLimit('1')).toEqual({ ok: true, value: 1 });
    expect(parseStrictDropViewLimit('100')).toEqual({ ok: true, value: 100 });
    expect(parseStrictDropViewLimit(2.5).ok).toBe(false);
  });

  it('normalizes burn-after-reading conflicts to a strict single-opening limit (maxViews = 1)', () => {
    const resolved = resolveEffectiveDropLimits({ burnAfterReading: true, maxViews: 10 });
    expect(resolved).toEqual({ burnAfterReading: true, maxViews: 1 });

    const validated = DropCreateInputSchema.parse({
      drop_type: 'text',
      expiry: '1h',
      text_content: 'N1 test',
      burn_after_reading: true,
      max_views: 10,
    });
    expect(validated.burn_after_reading).toBe(true);
    expect(validated.max_views).toBe(1);
  });

  it('rejects decimal and out-of-range max_views in shared validation schema', () => {
    for (const bad of ['0', '2.5', '101', 0, 2.5, 101]) {
      const result = DropCreateInputSchema.safeParse({
        drop_type: 'text',
        expiry: '1h',
        text_content: 'N1 test',
        max_views: bad,
      });
      expect(result.success).toBe(false);
    }
  });

  it('derives accurate plain-English summaries for unlimited, custom, single-view, and burn modes', () => {
    const singleWithPassword = evaluateDropAccess({
      expiry: '1h',
      viewLimitOption: 'none',
      customViewLimit: '',
      burnAfterReading: true,
      isPasswordProtected: true,
    });
    expect(singleWithPassword).toMatchObject({
      valid: true,
      maxViews: 1,
      burnAfterReading: true,
      customViewError: null,
      summary: 'Your link expires in 1 hour. It can be opened once and requires a password.',
    });

    const singlePresetWithPassword = evaluateDropAccess({
      expiry: '1h',
      viewLimitOption: '1',
      customViewLimit: '',
      burnAfterReading: false,
      isPasswordProtected: true,
    });
    expect(singlePresetWithPassword.summary).toBe(
      'Your link expires in 1 hour. It can be opened once and requires a password.'
    );

    const customTen = evaluateDropAccess({
      expiry: '6h',
      viewLimitOption: 'custom',
      customViewLimit: '10',
      burnAfterReading: false,
      isPasswordProtected: false,
    });
    expect(customTen).toMatchObject({
      valid: true,
      maxViews: 10,
      burnAfterReading: false,
      summary: 'Your link expires in 6 hours. It can be opened up to 10 times without a password.',
    });

    const invalidDecimal = evaluateDropAccess({
      expiry: '1h',
      viewLimitOption: 'custom',
      customViewLimit: '2.5',
      burnAfterReading: false,
      isPasswordProtected: false,
    });
    expect(invalidDecimal.valid).toBe(false);
    expect(invalidDecimal.customViewError).toMatch(/whole number from 1 to 100/i);
    expect(invalidDecimal.summary).toBeNull();

    const unlimited = evaluateDropAccess({
      expiry: '7d',
      viewLimitOption: 'none',
      customViewLimit: '',
      burnAfterReading: false,
      isPasswordProtected: false,
    });
    expect(unlimited.summary).toBe(
      'Your link expires in 7 days. It has no opening limit before expiry and does not require a password.'
    );
  });
});
