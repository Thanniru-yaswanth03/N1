'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  calculateAgeFromIsoDate,
  calculateDiscountBreakdown,
  calculateGstBreakdown,
  calculateLoanEmi,
  calculatePercentChange,
  calculatePercentOf,
  calculateWhatPercentOf,
  formatInrAmount,
  formatLocalIsoDate,
} from '../../../lib/calculators';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';

function toInputText(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

// ── 1. GST Calculator ───────────────────────────────────────────────────────
export function GstCalculatorTool() {
  const uid = useId();
  const [amount, setAmount] = useWorkspaceScopedState<string | number>('gst_amount', '1000');
  const [rate, setRate] = useWorkspaceScopedState<string | number>('gst_rate', '18');
  const [isInclusive, setIsInclusive] = useWorkspaceScopedState<boolean>('gst_inclusive', false);

  const rates = [0, 3, 5, 12, 18, 28];

  const amountText = toInputText(amount);
  const rateText = toInputText(rate);

  const result = useMemo(
    () => calculateGstBreakdown(amountText, rateText, isInclusive),
    [amountText, rateText, isInclusive]
  );

  const numericRate = Number(rateText);
  const halfRateLabel = Number.isFinite(numericRate) && numericRate >= 0 ? `${numericRate / 2}%` : '—';

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label
              htmlFor={`${uid}-gst-amount`}
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-2"
            >
              Initial Amount (₹)
            </label>
            <input
              id={`${uid}-gst-amount`}
              type="number"
              min="0"
              step="any"
              value={amountText}
              onChange={e => setAmount(e.target.value)}
              aria-invalid={Boolean(result.errors.amount)}
              aria-describedby={result.errors.amount ? `${uid}-gst-amount-err` : undefined}
              className="w-full p-3 rounded-lg border border-n1-border bg-n1-surface-raised text-lg font-mono font-bold text-n1-text-primary focus:outline-none focus:border-n1-accent"
            />
            {result.errors.amount && (
              <p id={`${uid}-gst-amount-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
                {result.errors.amount}
              </p>
            )}
          </div>

          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary mb-2">
              Calculation Type
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsInclusive(false)}
                className={`py-3 text-xs font-semibold rounded-lg border transition-colors ${
                  !isInclusive
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-bold'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                GST Exclusive (+ Add GST)
              </button>
              <button
                type="button"
                onClick={() => setIsInclusive(true)}
                className={`py-3 text-xs font-semibold rounded-lg border transition-colors ${
                  isInclusive
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-bold'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                GST Inclusive (Extract GST)
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`${uid}-gst-rate`}
              className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary"
            >
              Tax Slab Rate (%)
            </label>
            <div className="w-28">
              <input
                id={`${uid}-gst-rate`}
                type="number"
                min="0"
                max="100"
                step="any"
                value={rateText}
                onChange={e => setRate(e.target.value)}
                aria-invalid={Boolean(result.errors.rate)}
                aria-describedby={result.errors.rate ? `${uid}-gst-rate-err` : undefined}
                className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-mono font-bold text-n1-text-primary focus:outline-none focus:border-n1-accent"
              />
            </div>
          </div>
          {result.errors.rate && (
            <p id={`${uid}-gst-rate-err`} role="alert" className="text-xs text-n1-error-text">
              {result.errors.rate}
            </p>
          )}
          <div className="flex flex-wrap gap-2.5">
            {rates.map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setRate(String(r))}
                className={`px-4 py-2 text-xs font-mono font-bold rounded-lg border transition-colors ${
                  rateText.trim() !== '' && Number(rateText) === r
                    ? 'border-n1-success-border bg-n1-success-soft text-n1-success-text'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                {r}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Result Cards */}
      {result.ok ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-n1-text-muted block mb-1">
              Base Net Amount
            </span>
            <span className="text-xl font-mono font-bold text-n1-text-primary">
              {formatInrAmount(result.baseAmount, 2)}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-n1-text-muted block mb-1">
              Total GST ({rateText}%)
            </span>
            <span className="text-xl font-mono font-bold text-n1-warning-text">
              {formatInrAmount(result.gstAmount, 2)}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-n1-text-muted block mb-1">
              CGST ({halfRateLabel})
            </span>
            <span className="text-xl font-mono font-bold text-n1-accent-text">
              {formatInrAmount(result.cgst, 2)}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-n1-text-muted block mb-1">
              SGST ({halfRateLabel})
            </span>
            <span className="text-xl font-mono font-bold text-n1-accent-text">
              {formatInrAmount(result.sgst, 2)}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-n1-success-border bg-n1-success-soft col-span-2 sm:col-span-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-n1-success-text block mb-1">
              Total Final Price
            </span>
            <span className="text-xl font-mono font-bold text-n1-success-text">
              {formatInrAmount(result.totalAmount, 2)}
            </span>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="p-4 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs text-n1-error-text"
        >
          Fix the highlighted inputs above to see the GST breakdown.
        </div>
      )}
    </div>
  );
}

// ── 2. Loan EMI Calculator ──────────────────────────────────────────────────
export function EmiCalculatorTool() {
  const uid = useId();
  const [loanAmount, setLoanAmount] = useWorkspaceScopedState<string | number>('emi_loan', '1000000');
  const [interestRate, setInterestRate] = useWorkspaceScopedState<string | number>('emi_rate', '8.5');
  const [tenureYears, setTenureYears] = useWorkspaceScopedState<string | number>('emi_tenure', '5');

  const loanText = toInputText(loanAmount);
  const rateText = toInputText(interestRate);
  const tenureText = toInputText(tenureYears);

  const emiResult = useMemo(
    () => calculateLoanEmi(loanText, rateText, tenureText),
    [loanText, rateText, tenureText]
  );

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div>
          <label
            htmlFor={`${uid}-emi-principal`}
            className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-2"
          >
            Loan Amount (₹)
          </label>
          <input
            id={`${uid}-emi-principal`}
            type="number"
            min="1"
            step="1000"
            value={loanText}
            onChange={e => setLoanAmount(e.target.value)}
            aria-invalid={Boolean(emiResult.errors.loanAmount)}
            aria-describedby={emiResult.errors.loanAmount ? `${uid}-emi-principal-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
          />
          {emiResult.errors.loanAmount && (
            <p id={`${uid}-emi-principal-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {emiResult.errors.loanAmount}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${uid}-emi-rate`}
            className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary mb-2"
          >
            Interest Rate (% p.a.)
          </label>
          <input
            id={`${uid}-emi-rate`}
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={rateText}
            onChange={e => setInterestRate(e.target.value)}
            aria-invalid={Boolean(emiResult.errors.interestRate)}
            aria-describedby={emiResult.errors.interestRate ? `${uid}-emi-rate-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
          />
          {emiResult.errors.interestRate && (
            <p id={`${uid}-emi-rate-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {emiResult.errors.interestRate}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${uid}-emi-tenure`}
            className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary mb-2"
          >
            Tenure (Years)
          </label>
          <input
            id={`${uid}-emi-tenure`}
            type="number"
            min="0.1"
            max="100"
            step="any"
            value={tenureText}
            onChange={e => setTenureYears(e.target.value)}
            aria-invalid={Boolean(emiResult.errors.tenureYears)}
            aria-describedby={emiResult.errors.tenureYears ? `${uid}-emi-tenure-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
          />
          {emiResult.errors.tenureYears && (
            <p id={`${uid}-emi-tenure-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {emiResult.errors.tenureYears}
            </p>
          )}
        </div>
      </div>

      {emiResult.ok ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-xl border border-n1-accent-border bg-n1-accent-soft text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-n1-accent-text block mb-1">
              Monthly EMI
            </span>
            <span className="text-2xl sm:text-3xl font-mono font-bold text-n1-text-primary">
              ₹{Math.round(emiResult.monthlyEmi).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
              Total Interest Payable
            </span>
            <span className="text-2xl sm:text-3xl font-mono font-bold text-n1-warning-text">
              ₹{Math.round(emiResult.totalInterest).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
              Total Payment (Principal + Int)
            </span>
            <span className="text-2xl sm:text-3xl font-mono font-bold text-n1-success-text">
              ₹{Math.round(emiResult.totalPayment).toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="p-4 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs text-n1-error-text"
        >
          Fix the highlighted fields above to calculate monthly EMI.
        </div>
      )}
    </div>
  );
}

// ── 3. Percentage Calculator ────────────────────────────────────────────────
export function PercentageCalculatorTool() {
  const uid = useId();
  const [valA, setValA] = useWorkspaceScopedState<string | number>('pct_valA', '25');
  const [valB, setValB] = useWorkspaceScopedState<string | number>('pct_valB', '200');

  const [partA, setPartA] = useWorkspaceScopedState<string | number>('pct_partA', '50');
  const [partB, setPartB] = useWorkspaceScopedState<string | number>('pct_partB', '250');

  const [fromVal, setFromVal] = useWorkspaceScopedState<string | number>('pct_fromVal', '80');
  const [toVal, setToVal] = useWorkspaceScopedState<string | number>('pct_toVal', '120');

  const valAText = toInputText(valA);
  const valBText = toInputText(valB);
  const partAText = toInputText(partA);
  const partBText = toInputText(partB);
  const fromText = toInputText(fromVal);
  const toText = toInputText(toVal);

  const res1 = useMemo(() => calculatePercentOf(valAText, valBText), [valAText, valBText]);
  const res2 = useMemo(() => calculateWhatPercentOf(partAText, partBText), [partAText, partBText]);
  const res3 = useMemo(() => calculatePercentChange(fromText, toText), [fromText, toText]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Mode 1 */}
        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-n1-accent-text">
            What is X% of Y?
          </h4>
          <div className="space-y-3">
            <div>
              <label htmlFor={`${uid}-pct-x`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                Percentage (X%)
              </label>
              <input
                id={`${uid}-pct-x`}
                type="number"
                step="any"
                value={valAText}
                onChange={e => setValA(e.target.value)}
                aria-invalid={Boolean(res1.errors.first)}
                aria-describedby={res1.errors.first ? `${uid}-pct-x-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res1.errors.first && (
                <p id={`${uid}-pct-x-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res1.errors.first}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-pct-y`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                Base Value (Y)
              </label>
              <input
                id={`${uid}-pct-y`}
                type="number"
                step="any"
                value={valBText}
                onChange={e => setValB(e.target.value)}
                aria-invalid={Boolean(res1.errors.second)}
                aria-describedby={res1.errors.second ? `${uid}-pct-y-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res1.errors.second && (
                <p id={`${uid}-pct-y-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res1.errors.second}
                </p>
              )}
            </div>
          </div>
          <div className="pt-2 border-t border-n1-border-subtle">
            <span className="text-[10px] text-n1-text-muted block">Result:</span>
            <span className="text-xl font-mono font-bold text-n1-text-primary">
              {res1.ok ? res1.formatted : 'Undefined'}
            </span>
          </div>
        </div>

        {/* Mode 2 */}
        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-n1-info-text">
            X is what % of Y?
          </h4>
          <div className="space-y-3">
            <div>
              <label htmlFor={`${uid}-ratio-x`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                Part Value (X)
              </label>
              <input
                id={`${uid}-ratio-x`}
                type="number"
                step="any"
                value={partAText}
                onChange={e => setPartA(e.target.value)}
                aria-invalid={Boolean(res2.errors.first)}
                aria-describedby={res2.errors.first ? `${uid}-ratio-x-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res2.errors.first && (
                <p id={`${uid}-ratio-x-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res2.errors.first}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-ratio-y`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                Total Value (Y, non-zero)
              </label>
              <input
                id={`${uid}-ratio-y`}
                type="number"
                step="any"
                value={partBText}
                onChange={e => setPartB(e.target.value)}
                aria-invalid={Boolean(res2.errors.second)}
                aria-describedby={res2.errors.second ? `${uid}-ratio-y-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res2.errors.second && (
                <p id={`${uid}-ratio-y-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res2.errors.second}
                </p>
              )}
            </div>
          </div>
          <div className="pt-2 border-t border-n1-border-subtle">
            <span className="text-[10px] text-n1-text-muted block">Result:</span>
            <span className="text-xl font-mono font-bold text-n1-text-primary">
              {res2.ok ? res2.formatted : 'Undefined'}
            </span>
          </div>
        </div>

        {/* Mode 3 */}
        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-n1-success-text">
            Increase / Decrease %
          </h4>
          <div className="space-y-3">
            <div>
              <label htmlFor={`${uid}-chg-from`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                From Value (non-zero)
              </label>
              <input
                id={`${uid}-chg-from`}
                type="number"
                step="any"
                value={fromText}
                onChange={e => setFromVal(e.target.value)}
                aria-invalid={Boolean(res3.errors.first)}
                aria-describedby={res3.errors.first ? `${uid}-chg-from-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res3.errors.first && (
                <p id={`${uid}-chg-from-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res3.errors.first}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-chg-to`} className="block text-[11px] font-medium text-n1-text-secondary mb-1">
                To Value
              </label>
              <input
                id={`${uid}-chg-to`}
                type="number"
                step="any"
                value={toText}
                onChange={e => setToVal(e.target.value)}
                aria-invalid={Boolean(res3.errors.second)}
                aria-describedby={res3.errors.second ? `${uid}-chg-to-err` : undefined}
                className="w-full p-2 rounded-lg bg-n1-surface-raised border border-n1-border text-xs font-mono text-n1-text-primary"
              />
              {res3.errors.second && (
                <p id={`${uid}-chg-to-err`} role="alert" className="mt-1 text-[11px] text-n1-error-text">
                  {res3.errors.second}
                </p>
              )}
            </div>
          </div>
          <div className="pt-2 border-t border-n1-border-subtle">
            <span className="text-[10px] text-n1-text-muted block">Change:</span>
            <span className="text-xl font-mono font-bold text-n1-success-text">
              {res3.ok ? res3.formatted : 'Undefined'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 4. Discount & Savings Calculator ────────────────────────────────────────
export function DiscountCalculatorTool() {
  const uid = useId();
  const [originalPrice, setOriginalPrice] = useWorkspaceScopedState<string | number>('disc_price', '2499');
  const [discountPercent, setDiscountPercent] = useWorkspaceScopedState<string | number>('disc_pct', '30');
  const [extraCoupon, setExtraCoupon] = useWorkspaceScopedState<string | number>('disc_extra', '10');

  const priceText = toInputText(originalPrice);
  const d1Text = toInputText(discountPercent);
  const d2Text = toInputText(extraCoupon);

  const result = useMemo(
    () => calculateDiscountBreakdown(priceText, d1Text, d2Text),
    [priceText, d1Text, d2Text]
  );

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div>
          <label
            htmlFor={`${uid}-disc-price`}
            className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-2"
          >
            Original Price (₹)
          </label>
          <input
            id={`${uid}-disc-price`}
            type="number"
            min="0"
            step="any"
            value={priceText}
            onChange={e => setOriginalPrice(e.target.value)}
            aria-invalid={Boolean(result.errors.originalPrice)}
            aria-describedby={result.errors.originalPrice ? `${uid}-disc-price-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none"
          />
          {result.errors.originalPrice && (
            <p id={`${uid}-disc-price-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {result.errors.originalPrice}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${uid}-disc-primary`}
            className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary mb-2"
          >
            Primary Discount (%)
          </label>
          <input
            id={`${uid}-disc-primary`}
            type="number"
            min="0"
            max="100"
            step="any"
            value={d1Text}
            onChange={e => setDiscountPercent(e.target.value)}
            aria-invalid={Boolean(result.errors.discountPercent)}
            aria-describedby={result.errors.discountPercent ? `${uid}-disc-primary-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none"
          />
          {result.errors.discountPercent && (
            <p id={`${uid}-disc-primary-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {result.errors.discountPercent}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${uid}-disc-extra`}
            className="block text-xs font-semibold uppercase tracking-wider text-n1-text-secondary mb-2"
          >
            Extra Coupon Discount (%)
          </label>
          <input
            id={`${uid}-disc-extra`}
            type="number"
            min="0"
            max="100"
            step="any"
            value={d2Text}
            onChange={e => setExtraCoupon(e.target.value)}
            aria-invalid={Boolean(result.errors.extraCoupon)}
            aria-describedby={result.errors.extraCoupon ? `${uid}-disc-extra-err` : undefined}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none"
          />
          {result.errors.extraCoupon && (
            <p id={`${uid}-disc-extra-err`} role="alert" className="mt-1.5 text-xs text-n1-error-text">
              {result.errors.extraCoupon}
            </p>
          )}
        </div>
      </div>

      {result.ok ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-xl border border-n1-success-border bg-n1-success-soft text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-n1-success-text block mb-1">
              You Pay (Final Price)
            </span>
            <span className="text-3xl font-mono font-bold text-n1-text-primary">
              {formatInrAmount(result.finalPrice, 2)}
            </span>
          </div>

          <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-n1-text-muted block mb-1">
              You Save
            </span>
            <span className="text-3xl font-mono font-bold text-n1-accent-text">
              {formatInrAmount(result.totalSaved, 2)}
            </span>
          </div>

          <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
              Total Discount
            </span>
            <span className="text-3xl font-mono font-bold text-n1-warning-text">
              {result.effectivePercent.toFixed(1)}% OFF
            </span>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="p-4 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs text-n1-error-text"
        >
          Enter a non-negative price and discount percentages between 0% and 100%.
        </div>
      )}
    </div>
  );
}

// ── 5. Age & Milestone Calculator ───────────────────────────────────────────
export function AgeCalculatorTool() {
  const uid = useId();
  const [birthDate, setBirthDate] = useWorkspaceScopedState<string>('age_birthDate', '2000-01-15');
  const [referenceNow, setReferenceNow] = useState<Date | null>(null);

  useEffect(() => {
    setReferenceNow(new Date());
  }, []);

  const maxIsoDate = useMemo(
    () => (referenceNow ? formatLocalIsoDate(referenceNow) : undefined),
    [referenceNow]
  );

  const ageData = useMemo(() => {
    if (!referenceNow) return null;
    return calculateAgeFromIsoDate(birthDate, referenceNow);
  }, [birthDate, referenceNow]);

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-3 max-w-md mx-auto">
        <label
          htmlFor={`${uid}-age-dob`}
          className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]"
        >
          Select Date of Birth
        </label>
        <input
          id={`${uid}-age-dob`}
          type="date"
          max={maxIsoDate}
          value={birthDate}
          onChange={e => setBirthDate(e.target.value)}
          aria-invalid={Boolean(ageData && !ageData.ok)}
          aria-describedby={ageData && !ageData.ok ? `${uid}-age-dob-err` : undefined}
          className="w-full p-3 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-text-primary focus:outline-none focus:border-n1-accent"
        />
        {ageData && !ageData.ok && ageData.error && (
          <p id={`${uid}-age-dob-err`} role="alert" className="text-xs text-n1-error-text">
            {ageData.error}
          </p>
        )}
      </div>

      {ageData && ageData.ok && (
        <div className="space-y-4">
          {/* Exact Age */}
          <div className="p-6 rounded-2xl border border-n1-accent-border bg-n1-accent-soft text-center">
            <span className="text-xs uppercase tracking-wider font-semibold text-n1-accent-text block mb-2">
              Exact Age
            </span>
            <div className="text-3xl sm:text-4xl font-mono font-bold text-n1-text-primary tracking-tight">
              {ageData.years} <span className="text-sm font-normal text-n1-accent-text mr-2">years</span>
              {ageData.months} <span className="text-sm font-normal text-n1-accent-text mr-2">months</span>
              {ageData.days} <span className="text-sm font-normal text-n1-accent-text">days</span>
            </div>
          </div>

          {/* Breakdown cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
                Days Lived
              </span>
              <span className="text-xl font-mono font-bold text-n1-success-text">
                {ageData.totalDays.toLocaleString()} days
              </span>
            </div>

            <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
                Hours Lived
              </span>
              <span className="text-xl font-mono font-bold text-n1-info-text">
                ~{ageData.totalHours.toLocaleString()} hrs
              </span>
            </div>

            <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)] block mb-1">
                Next Birthday In
              </span>
              <span className="text-xl font-mono font-bold text-n1-warning-text">
                {ageData.isBirthdayToday ? 'Today!' : `${ageData.daysUntilNext} days`}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
