/**
 * N1 Platform Canonical Constants
 * Strictly adheres to specifications in PRODUCT_SPEC.md
 */

export const MAX_FILES_PER_DROP = 10;
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_TOTAL_DROP_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_TEXT_CHARACTERS = 10_000;

export const ALLOWED_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'txt',
  'zip',
] as const;

export type AllowedExtension = (typeof ALLOWED_EXTENSIONS)[number];

export const EXPIRY_PRESETS = ['15m', '1h', '6h', '24h', '7d'] as const;
export type ExpiryPreset = (typeof EXPIRY_PRESETS)[number];

export const EXPIRY_DURATIONS_MS: Record<ExpiryPreset, number> = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

export const SHORT_CODE_LENGTH = 6;
export const DELETION_TOKEN_BYTES = 32;

export const MIN_MAX_VIEWS = 1;
export const MAX_MAX_VIEWS = 100;

export const EXPIRY_LABELS: Record<ExpiryPreset, string> = {
  '15m': '15 minutes',
  '1h': '1 hour',
  '6h': '6 hours',
  '24h': '24 hours',
  '7d': '7 days',
};

export type ParsedViewLimitResult =
  | { ok: true; value: number }
  | { ok: false; reason: string };

/**
 * Strictly validates a custom view-limit input as a whole integer in [1, 100].
 * Rejects decimals (e.g. "2.5"), zero, negatives, scientific notation, and out-of-range values.
 */
export function parseStrictDropViewLimit(raw: string | number): ParsedViewLimitResult {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < MIN_MAX_VIEWS || raw > MAX_MAX_VIEWS) {
      return {
        ok: false,
        reason: `Enter a whole number from ${MIN_MAX_VIEWS} to ${MAX_MAX_VIEWS}.`,
      };
    }
    return { ok: true, value: raw };
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      reason: `Enter a whole number from ${MIN_MAX_VIEWS} to ${MAX_MAX_VIEWS}.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < MIN_MAX_VIEWS || parsed > MAX_MAX_VIEWS) {
    return {
      ok: false,
      reason: `Enter a whole number from ${MIN_MAX_VIEWS} to ${MAX_MAX_VIEWS}.`,
    };
  }

  return { ok: true, value: parsed };
}

/**
 * Normalizes effective drop access rules:
 * when Delete after one opening (burnAfterReading) is enabled, the effective view limit is always 1.
 */
export function resolveEffectiveDropLimits(params: {
  burnAfterReading: boolean;
  maxViews: number | null;
}): { burnAfterReading: boolean; maxViews: number | null } {
  if (params.burnAfterReading) {
    return { burnAfterReading: true, maxViews: 1 };
  }
  return {
    burnAfterReading: false,
    maxViews: params.maxViews,
  };
}

export * from './board-templates.js';
export * from './duel-categories.js';
