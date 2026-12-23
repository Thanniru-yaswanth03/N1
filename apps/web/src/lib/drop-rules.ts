import {
  EXPIRY_LABELS,
  EXPIRY_PRESETS,
  type ExpiryPreset,
  MAX_MAX_VIEWS,
  MIN_MAX_VIEWS,
  parseStrictDropViewLimit,
  resolveEffectiveDropLimits,
} from '@n1/shared';

export type ViewLimitSelectOption = 'none' | '1' | '2' | '5' | '10' | 'custom';

export const DROP_EXPIRY_UI_OPTIONS: Array<{
  value: ExpiryPreset;
  label: string;
  desc: string;
}> = EXPIRY_PRESETS.map(preset => ({
  value: preset,
  label: preset,
  desc:
    preset === '1h'
      ? `${EXPIRY_LABELS[preset]} (recommended)`
      : EXPIRY_LABELS[preset],
}));

export interface EvaluatedDropAccess {
  valid: boolean;
  maxViews: number | null;
  burnAfterReading: boolean;
  customViewError: string | null;
  summary: string | null;
}

/**
 * Resolves the effective max-view & burn state and computes an exact plain-English
 * summary sentence matching the selected options.
 */
export function evaluateDropAccess(params: {
  expiry: ExpiryPreset;
  viewLimitOption: ViewLimitSelectOption;
  customViewLimit: string;
  burnAfterReading: boolean;
  isPasswordProtected: boolean;
}): EvaluatedDropAccess {
  let rawMaxViews: number | null = null;
  let customViewError: string | null = null;

  if (!params.burnAfterReading) {
    if (params.viewLimitOption === 'custom') {
      const parsed = parseStrictDropViewLimit(params.customViewLimit);
      if (!parsed.ok) {
        customViewError = params.customViewLimit.trim().length === 0
          ? `Enter a whole number from ${MIN_MAX_VIEWS} to ${MAX_MAX_VIEWS}.`
          : parsed.reason;
        return {
          valid: false,
          maxViews: null,
          burnAfterReading: false,
          customViewError,
          summary: null,
        };
      }
      rawMaxViews = parsed.value;
    } else if (params.viewLimitOption !== 'none') {
      rawMaxViews = Number(params.viewLimitOption);
    }
  }

  const effective = resolveEffectiveDropLimits({
    burnAfterReading: params.burnAfterReading,
    maxViews: rawMaxViews,
  });

  const expiryText = EXPIRY_LABELS[params.expiry];
  let openingClause: string;
  if (effective.maxViews === 1) {
    openingClause = params.isPasswordProtected
      ? 'It can be opened once and requires a password.'
      : 'It can be opened once without a password.';
  } else if (effective.maxViews !== null) {
    openingClause = params.isPasswordProtected
      ? `It can be opened up to ${effective.maxViews} times and requires a password.`
      : `It can be opened up to ${effective.maxViews} times without a password.`;
  } else {
    openingClause = params.isPasswordProtected
      ? 'It has no opening limit before expiry and requires a password.'
      : 'It has no opening limit before expiry and does not require a password.';
  }

  return {
    valid: true,
    maxViews: effective.maxViews,
    burnAfterReading: effective.burnAfterReading,
    customViewError: null,
    summary: `Your link expires in ${expiryText}. ${openingClause}`,
  };
}
