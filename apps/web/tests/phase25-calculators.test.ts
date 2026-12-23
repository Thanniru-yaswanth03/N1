import { describe, expect, it } from 'vitest';
import {
  calculateAgeFromIsoDate,
  calculateDiscountBreakdown,
  calculateGstBreakdown,
  calculateLoanEmi,
  calculatePercentChange,
  calculatePercentOf,
  calculateWhatPercentOf,
  formatInrAmount,
  parseCalculatorNumber,
} from '../src/lib/calculators';

describe('Phase 25 — Calculator Validation & Arithmetic Accuracy', () => {
  it('distinguishes blank, invalid, zero, and valid numeric inputs uniformly', () => {
    expect(parseCalculatorNumber('', { label: 'Amount' })).toMatchObject({ ok: false, kind: 'blank' });
    expect(parseCalculatorNumber('   ', { label: 'Amount' })).toMatchObject({ ok: false, kind: 'blank' });
    expect(parseCalculatorNumber('Infinity', { label: 'Amount' })).toMatchObject({ ok: false, kind: 'invalid' });
    expect(parseCalculatorNumber('0', { label: 'Y', allowZero: false })).toMatchObject({ ok: false, kind: 'range' });
    expect(parseCalculatorNumber('0', { label: 'Rate', min: 0 })).toEqual({ ok: true, value: 0 });
  });

  it.each([
    { loan: '12000', rate: '0', years: '1', ok: true, emi: 1000, interest: 0, total: 12000 },
    { loan: '1000000', rate: '8.5', years: '5', ok: true, emi: 20517, interest: 230992, total: 1230992 },
    { loan: '100000', rate: '8.5', years: '0', ok: false },
    { loan: '0', rate: '8.5', years: '5', ok: false },
    { loan: '', rate: '8.5', years: '5', ok: false },
    { loan: '100000000', rate: '10.25', years: '20', ok: true, emi: 981643 },
  ])('Loan EMI table case: %o', row => {
    const res = calculateLoanEmi(row.loan, row.rate, row.years);
    expect(res.ok).toBe(row.ok);
    if (row.ok && row.emi !== undefined) {
      expect(Math.round(res.monthlyEmi)).toBe(row.emi);
      if (row.interest !== undefined) expect(Math.round(res.totalInterest)).toBe(row.interest);
      if (row.total !== undefined) expect(Math.round(res.totalPayment)).toBe(row.total);
    }
  });

  it('Percentage calculator rejects zero denominators cleanly and computes zero numerators / positive changes', () => {
    expect(calculateWhatPercentOf('50', '0')).toMatchObject({ ok: false });
    expect(calculateWhatPercentOf('0', '50')).toMatchObject({ ok: true, formatted: '0.00%' });
    expect(calculatePercentChange('0', '120')).toMatchObject({ ok: false });
    expect(calculatePercentChange('80', '120')).toMatchObject({ ok: true, formatted: '+50.00%' });
    expect(calculatePercentOf('25', '200')).toMatchObject({ ok: true, formatted: '50.00' });
  });

  it.each([
    { price: '2499', d1: '150', d2: '10', ok: false },
    { price: '-100', d1: '10', d2: '0', ok: false },
    { price: '2499', d1: '10', d2: '-5', ok: false },
    { price: '2499', d1: '30', d2: '10', ok: true, pay: '₹1,574.37', saved: '₹924.63', pct: '37.0' },
  ])('Discount calculator table case: %o', row => {
    const res = calculateDiscountBreakdown(row.price, row.d1, row.d2);
    expect(res.ok).toBe(row.ok);
    if (row.ok) {
      expect(formatInrAmount(res.finalPrice, 2)).toBe(row.pay);
      expect(formatInrAmount(res.totalSaved, 2)).toBe(row.saved);
      expect(res.effectivePercent.toFixed(1)).toBe(row.pct);
    }
  });

  it('Age calculator blocks future dates against fixed local clock and computes birthday-today & leap-day accurately', () => {
    const fixedClock = new Date(2026, 11, 17, 15, 30, 0); // Dec 17, 2026 local

    const future = calculateAgeFromIsoDate('2030-01-01', fixedClock);
    expect(future.ok).toBe(false);
    expect(future.error).toBe('Choose today or an earlier date.');

    const bornToday = calculateAgeFromIsoDate('2026-12-17', fixedClock);
    expect(bornToday).toMatchObject({
      ok: true,
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
      isBirthdayToday: true,
      daysUntilNext: 0,
    });

    const adultBirthdayToday = calculateAgeFromIsoDate('2000-12-17', fixedClock);
    expect(adultBirthdayToday).toMatchObject({
      ok: true,
      years: 26,
      months: 0,
      days: 0,
      isBirthdayToday: true,
      daysUntilNext: 0,
    });

    const leapBorn = calculateAgeFromIsoDate('2000-02-29', new Date(2024, 1, 29, 9, 0, 0));
    expect(leapBorn).toMatchObject({
      ok: true,
      years: 24,
      months: 0,
      days: 0,
      isBirthdayToday: true,
    });

    const invalidFeb = calculateAgeFromIsoDate('2025-02-29', fixedClock);
    expect(invalidFeb.ok).toBe(false);
  });

  it('GST calculator agrees between exclusive and inclusive modes and supports 0% rate cleanly', () => {
    const excl = calculateGstBreakdown('1000', '18', false);
    const incl = calculateGstBreakdown('1180', '18', true);
    expect(excl.ok).toBe(true);
    expect(incl.ok).toBe(true);
    expect(excl.gstAmount).toBeCloseTo(180, 6);
    expect(incl.gstAmount).toBeCloseTo(180, 6);
    expect(excl.totalAmount).toBeCloseTo(1180, 6);
    expect(incl.baseAmount).toBeCloseTo(1000, 6);

    const zeroRate = calculateGstBreakdown('1000', '0', true);
    expect(zeroRate).toMatchObject({ ok: true, baseAmount: 1000, gstAmount: 0, totalAmount: 1000 });
    expect(calculateGstBreakdown('', '18', false).ok).toBe(false);
  });
});
