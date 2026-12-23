export type ParsedNumberResult =
  | { ok: true; value: number }
  | { ok: false; kind: 'blank' | 'invalid' | 'range'; error: string };

export interface NumberRuleOptions {
  label: string;
  min?: number;
  max?: number;
  allowZero?: boolean;
  zeroError?: string;
  minError?: string;
  maxError?: string;
}

/**
 * Shared calculator field validator distinguishing blank, non-finite/malformed,
 * zero-denominator, and out-of-range numeric values before computation.
 */
export function parseCalculatorNumber(
  rawInput: string | number | null | undefined,
  opts: NumberRuleOptions
): ParsedNumberResult {
  const raw = rawInput === null || rawInput === undefined ? '' : String(rawInput).trim();
  if (!raw) {
    return { ok: false, kind: 'blank', error: `${opts.label} is required.` };
  }

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return { ok: false, kind: 'invalid', error: `Enter a valid number for ${opts.label}.` };
  }

  if (opts.allowZero === false && value === 0) {
    return {
      ok: false,
      kind: 'range',
      error: opts.zeroError ?? `${opts.label} must be non-zero.`,
    };
  }

  if (opts.min !== undefined && value < opts.min) {
    return {
      ok: false,
      kind: 'range',
      error: opts.minError ?? `${opts.label} must be at least ${opts.min}.`,
    };
  }

  if (opts.max !== undefined && value > opts.max) {
    return {
      ok: false,
      kind: 'range',
      error: opts.maxError ?? `${opts.label} cannot exceed ${opts.max}.`,
    };
  }

  return { ok: true, value };
}

export function formatInrAmount(amount: number, fractionDigits = 2): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`;
}

export interface GstCalculation {
  ok: boolean;
  baseAmount: number;
  gstAmount: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
  errors: {
    amount?: string;
    rate?: string;
  };
}

export function calculateGstBreakdown(
  amountRaw: string | number,
  rateRaw: string | number,
  isInclusive: boolean
): GstCalculation {
  const parsedAmount = parseCalculatorNumber(amountRaw, {
    label: 'Initial amount',
    min: 0,
    minError: 'Initial amount cannot be negative.',
  });
  const parsedRate = parseCalculatorNumber(rateRaw, {
    label: 'GST rate',
    min: 0,
    max: 100,
    minError: 'GST rate cannot be negative.',
    maxError: 'GST rate must be between 0% and 100%.',
  });

  if (!parsedAmount.ok || !parsedRate.ok) {
    return {
      ok: false,
      baseAmount: 0,
      gstAmount: 0,
      cgst: 0,
      sgst: 0,
      totalAmount: 0,
      errors: {
        amount: parsedAmount.ok ? undefined : parsedAmount.error,
        rate: parsedRate.ok ? undefined : parsedRate.error,
      },
    };
  }

  const val = parsedAmount.value;
  const r = parsedRate.value;

  if (isInclusive) {
    const baseAmount = (val * 100) / (100 + r);
    const gstAmount = val - baseAmount;
    return {
      ok: true,
      baseAmount,
      gstAmount,
      cgst: gstAmount / 2,
      sgst: gstAmount / 2,
      totalAmount: val,
      errors: {},
    };
  }

  const gstAmount = (val * r) / 100;
  return {
    ok: true,
    baseAmount: val,
    gstAmount,
    cgst: gstAmount / 2,
    sgst: gstAmount / 2,
    totalAmount: val + gstAmount,
    errors: {},
  };
}

export interface EmiCalculation {
  ok: boolean;
  monthlyEmi: number;
  totalInterest: number;
  totalPayment: number;
  months: number;
  errors: {
    loanAmount?: string;
    interestRate?: string;
    tenureYears?: string;
  };
}

export function calculateLoanEmi(
  loanAmountRaw: string | number,
  interestRateRaw: string | number,
  tenureYearsRaw: string | number
): EmiCalculation {
  const parsedPrincipal = parseCalculatorNumber(loanAmountRaw, {
    label: 'Loan amount',
    min: 1,
    allowZero: false,
    zeroError: 'Loan amount must be greater than ₹0.',
    minError: 'Loan amount must be at least ₹1.',
  });
  const parsedRate = parseCalculatorNumber(interestRateRaw, {
    label: 'Interest rate',
    min: 0,
    max: 100,
    minError: 'Interest rate cannot be negative.',
    maxError: 'Interest rate cannot exceed 100% p.a.',
  });
  const parsedTenure = parseCalculatorNumber(tenureYearsRaw, {
    label: 'Loan tenure',
    min: 1 / 12,
    max: 100,
    allowZero: false,
    zeroError: 'Loan tenure must be greater than 0 years.',
    minError: 'Loan tenure must be greater than 0 years.',
    maxError: 'Loan tenure cannot exceed 100 years.',
  });

  if (!parsedPrincipal.ok || !parsedRate.ok || !parsedTenure.ok) {
    return {
      ok: false,
      monthlyEmi: 0,
      totalInterest: 0,
      totalPayment: 0,
      months: 0,
      errors: {
        loanAmount: parsedPrincipal.ok ? undefined : parsedPrincipal.error,
        interestRate: parsedRate.ok ? undefined : parsedRate.error,
        tenureYears: parsedTenure.ok ? undefined : parsedTenure.error,
      },
    };
  }

  const principal = parsedPrincipal.value;
  const annualRate = parsedRate.value;
  const months = parsedTenure.value * 12;

  if (!Number.isFinite(months) || months <= 0) {
    return {
      ok: false,
      monthlyEmi: 0,
      totalInterest: 0,
      totalPayment: 0,
      months: 0,
      errors: { tenureYears: 'Loan tenure must produce at least 1 monthly payment.' },
    };
  }

  if (annualRate === 0) {
    const monthlyEmi = principal / months;
    return {
      ok: true,
      monthlyEmi,
      totalInterest: 0,
      totalPayment: principal,
      months,
      errors: {},
    };
  }

  const r = annualRate / 12 / 100;
  const growth = Math.pow(1 + r, months);
  const monthlyEmi = (principal * r * growth) / (growth - 1);
  if (!Number.isFinite(monthlyEmi)) {
    return {
      ok: false,
      monthlyEmi: 0,
      totalInterest: 0,
      totalPayment: 0,
      months,
      errors: { interestRate: 'Rate and tenure combination exceeds finite numeric bounds.' },
    };
  }

  const totalPayment = monthlyEmi * months;
  const totalInterest = totalPayment - principal;

  return {
    ok: true,
    monthlyEmi,
    totalInterest,
    totalPayment,
    months,
    errors: {},
  };
}

export interface PercentageModeResult {
  ok: boolean;
  formatted: string;
  numericValue: number | null;
  errors: {
    first?: string;
    second?: string;
  };
}

export function calculatePercentOf(
  percentRaw: string | number,
  baseRaw: string | number
): PercentageModeResult {
  const p = parseCalculatorNumber(percentRaw, { label: 'Percentage (X)' });
  const b = parseCalculatorNumber(baseRaw, { label: 'Base value (Y)' });
  if (!p.ok || !b.ok) {
    return {
      ok: false,
      formatted: '',
      numericValue: null,
      errors: {
        first: p.ok ? undefined : p.error,
        second: b.ok ? undefined : b.error,
      },
    };
  }
  const value = (p.value * b.value) / 100;
  if (!Number.isFinite(value)) {
    return { ok: false, formatted: '', numericValue: null, errors: { first: 'Result exceeds finite bounds.' } };
  }
  return { ok: true, formatted: value.toFixed(2), numericValue: value, errors: {} };
}

export function calculateWhatPercentOf(
  partRaw: string | number,
  totalRaw: string | number
): PercentageModeResult {
  const part = parseCalculatorNumber(partRaw, { label: 'Part value (X)' });
  const total = parseCalculatorNumber(totalRaw, {
    label: 'Total value (Y)',
    allowZero: false,
    zeroError: 'Total value (Y) must be non-zero.',
  });
  if (!part.ok || !total.ok) {
    return {
      ok: false,
      formatted: '',
      numericValue: null,
      errors: {
        first: part.ok ? undefined : part.error,
        second: total.ok ? undefined : total.error,
      },
    };
  }
  const pct = (part.value / total.value) * 100;
  if (!Number.isFinite(pct)) {
    return { ok: false, formatted: '', numericValue: null, errors: { second: 'Total value (Y) must be non-zero.' } };
  }
  return { ok: true, formatted: `${pct.toFixed(2)}%`, numericValue: pct, errors: {} };
}

export function calculatePercentChange(
  fromRaw: string | number,
  toRaw: string | number
): PercentageModeResult {
  const from = parseCalculatorNumber(fromRaw, {
    label: 'From value',
    allowZero: false,
    zeroError: 'Starting value (From) must be non-zero.',
  });
  const to = parseCalculatorNumber(toRaw, { label: 'To value' });
  if (!from.ok || !to.ok) {
    return {
      ok: false,
      formatted: '',
      numericValue: null,
      errors: {
        first: from.ok ? undefined : from.error,
        second: to.ok ? undefined : to.error,
      },
    };
  }
  const pct = ((to.value - from.value) / from.value) * 100;
  if (!Number.isFinite(pct)) {
    return { ok: false, formatted: '', numericValue: null, errors: { first: 'Starting value (From) must be non-zero.' } };
  }
  return {
    ok: true,
    formatted: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
    numericValue: pct,
    errors: {},
  };
}

export interface DiscountCalculation {
  ok: boolean;
  finalPrice: number;
  totalSaved: number;
  effectivePercent: number;
  errors: {
    originalPrice?: string;
    discountPercent?: string;
    extraCoupon?: string;
  };
}

export function calculateDiscountBreakdown(
  priceRaw: string | number,
  primaryPctRaw: string | number,
  extraCouponRaw: string | number
): DiscountCalculation {
  const price = parseCalculatorNumber(priceRaw, {
    label: 'Original price',
    min: 0,
    minError: 'Original price cannot be negative.',
  });
  const d1 = parseCalculatorNumber(primaryPctRaw, {
    label: 'Primary discount',
    min: 0,
    max: 100,
    minError: 'Primary discount must be between 0% and 100%.',
    maxError: 'Primary discount must be between 0% and 100%.',
  });
  const d2 = parseCalculatorNumber(extraCouponRaw, {
    label: 'Extra coupon discount',
    min: 0,
    max: 100,
    minError: 'Extra coupon discount must be between 0% and 100%.',
    maxError: 'Extra coupon discount must be between 0% and 100%.',
  });

  if (!price.ok || !d1.ok || !d2.ok) {
    return {
      ok: false,
      finalPrice: 0,
      totalSaved: 0,
      effectivePercent: 0,
      errors: {
        originalPrice: price.ok ? undefined : price.error,
        discountPercent: d1.ok ? undefined : d1.error,
        extraCoupon: d2.ok ? undefined : d2.error,
      },
    };
  }

  const afterFirst = price.value * (1 - d1.value / 100);
  const finalPrice = afterFirst * (1 - d2.value / 100);
  const totalSaved = price.value - finalPrice;
  const effectivePercent = price.value > 0 ? (totalSaved / price.value) * 100 : 0;

  return {
    ok: true,
    finalPrice,
    totalSaved,
    effectivePercent,
    errors: {},
  };
}

export interface AgeCalculation {
  ok: boolean;
  years: number;
  months: number;
  days: number;
  totalDays: number;
  totalHours: number;
  daysUntilNext: number;
  isBirthdayToday: boolean;
  error?: string;
}

export function formatLocalIsoDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseStrictIsoYmd(raw: string): { year: number; month: number; day: number } | null {
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function resolveBirthdayInYear(birthMonth: number, birthDay: number, targetYear: number): { year: number; month: number; day: number } {
  if (birthMonth === 2 && birthDay === 29) {
    const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
    return isLeap
      ? { year: targetYear, month: 2, day: 29 }
      : { year: targetYear, month: 3, day: 1 };
  }
  return { year: targetYear, month: birthMonth, day: birthDay };
}

export function calculateAgeFromIsoDate(
  birthDateRaw: string,
  referenceLocalDate: Date
): AgeCalculation {
  const emptyError = (error: string): AgeCalculation => ({
    ok: false,
    years: 0,
    months: 0,
    days: 0,
    totalDays: 0,
    totalHours: 0,
    daysUntilNext: 0,
    isBirthdayToday: false,
    error,
  });

  if (!birthDateRaw.trim()) {
    return emptyError('Enter a date of birth.');
  }

  const birth = parseStrictIsoYmd(birthDateRaw);
  if (!birth) {
    return emptyError('Enter a valid calendar date.');
  }

  const nowYear = referenceLocalDate.getFullYear();
  const nowMonth = referenceLocalDate.getMonth() + 1;
  const nowDay = referenceLocalDate.getDate();

  const birthEpochDays = Math.floor(Date.UTC(birth.year, birth.month - 1, birth.day) / 86_400_000);
  const nowEpochDays = Math.floor(Date.UTC(nowYear, nowMonth - 1, nowDay) / 86_400_000);

  if (birthEpochDays > nowEpochDays) {
    return emptyError('Choose today or an earlier date.');
  }

  let years = nowYear - birth.year;
  let months = nowMonth - birth.month;
  let days = nowDay - birth.day;

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(Date.UTC(nowYear, nowMonth - 1, 0)).getUTCDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalDays = nowEpochDays - birthEpochDays;
  const totalHours = totalDays * 24;

  const isBirthdayToday =
    (nowMonth === birth.month && nowDay === birth.day) ||
    (birth.month === 2 &&
      birth.day === 29 &&
      nowMonth === 3 &&
      nowDay === 1 &&
      !((nowYear % 4 === 0 && nowYear % 100 !== 0) || nowYear % 400 === 0));

  let daysUntilNext = 0;
  if (!isBirthdayToday) {
    let nextBday = resolveBirthdayInYear(birth.month, birth.day, nowYear);
    let nextEpochDays = Math.floor(Date.UTC(nextBday.year, nextBday.month - 1, nextBday.day) / 86_400_000);
    if (nextEpochDays <= nowEpochDays) {
      nextBday = resolveBirthdayInYear(birth.month, birth.day, nowYear + 1);
      nextEpochDays = Math.floor(Date.UTC(nextBday.year, nextBday.month - 1, nextBday.day) / 86_400_000);
    }
    daysUntilNext = nextEpochDays - nowEpochDays;
  }

  return {
    ok: true,
    years,
    months,
    days,
    totalDays,
    totalHours,
    daysUntilNext,
    isBirthdayToday,
  };
}
