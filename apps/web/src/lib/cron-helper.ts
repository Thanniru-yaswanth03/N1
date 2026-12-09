import { CronExpressionParser } from 'cron-parser';
import cronstrue from 'cronstrue';

export interface CronRunEntry {
  isoUtc: string;
  formattedInZone: string;
  formattedLocal: string;
}

export interface CronEvaluationResult {
  isValid: boolean;
  description: string;
  fieldCount: 5 | 6 | 0;
  timezoneUsed: string;
  nextRuns: CronRunEntry[];
  error: string | null;
}

export const CRON_TIMEZONE_OPTIONS = [
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { id: 'LOCAL', label: 'Local Browser Time' },
  { id: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { id: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { id: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { id: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { id: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
  { id: 'Asia/Tokyo', label: 'Asia/Tokyo (JST)' },
  { id: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
] as const;

export function resolveCronTimezone(tzOption: string): string {
  if (!tzOption || tzOption === 'LOCAL') {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }
  return tzOption;
}

/**
 * Parses and computes real upcoming execution timestamps and human description for 5-field
 * (standard POSIX) and 6-field (with leading seconds) cron expressions.
 */
export function evaluateCronExpression(
  expression: string,
  options?: {
    timezone?: string;
    count?: number;
    referenceDate?: Date;
  }
): CronEvaluationResult {
  const trimmed = expression.trim().replace(/\s+/g, ' ');
  const timezoneUsed = resolveCronTimezone(options?.timezone || 'UTC');
  const count = Math.max(1, Math.min(50, options?.count ?? 5));
  const referenceDate = options?.referenceDate ?? new Date();

  if (!trimmed) {
    return {
      isValid: false,
      description: '',
      fieldCount: 0,
      timezoneUsed,
      nextRuns: [],
      error: 'Enter a 5-field (or 6-field with seconds) cron expression.',
    };
  }

  if (trimmed.startsWith('@')) {
    return {
      isValid: false,
      description: '',
      fieldCount: 0,
      timezoneUsed,
      nextRuns: [],
      error:
        'Macro aliases (@daily, @hourly, @reboot) are outside the supported 5/6-field syntax. Expand to numeric fields instead.',
    };
  }

  const fields = trimmed.split(' ');
  if (fields.length !== 5 && fields.length !== 6) {
    return {
      isValid: false,
      description: '',
      fieldCount: 0,
      timezoneUsed,
      nextRuns: [],
      error: `Expected 5 standard fields (min hour dom mon dow) or 6 fields with seconds; received ${fields.length}.`,
    };
  }

  if (/[?LW#]/.test(trimmed)) {
    return {
      isValid: false,
      description: '',
      fieldCount: fields.length as 5 | 6,
      timezoneUsed,
      nextRuns: [],
      error:
        'Extended Quartz modifiers (?, L, W, #) are not supported. Use standard numeric/range/step expressions (*, -, /, ,).',
    };
  }

  try {
    const parsed = CronExpressionParser.parse(trimmed, {
      currentDate: referenceDate,
      tz: timezoneUsed,
    });
    const dates = parsed.take(count).map(cronDate => cronDate.toDate());
    const description = cronstrue.toString(trimmed, {
      throwExceptionOnParseError: true,
      verbose: false,
    });

    const zoneFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezoneUsed,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    });

    const localFmt = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    });

    const nextRuns: CronRunEntry[] = dates.map(d => ({
      isoUtc: d.toISOString(),
      formattedInZone: zoneFmt.format(d),
      formattedLocal: localFmt.format(d),
    }));

    return {
      isValid: true,
      description,
      fieldCount: fields.length as 5 | 6,
      timezoneUsed,
      nextRuns,
      error: null,
    };
  } catch (err: unknown) {
    return {
      isValid: false,
      description: '',
      fieldCount: fields.length as 5 | 6,
      timezoneUsed,
      nextRuns: [],
      error: err instanceof Error ? err.message : 'Invalid cron expression syntax.',
    };
  }
}
