'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  CRON_TIMEZONE_OPTIONS,
  evaluateCronExpression,
} from '../../../lib/cron-helper';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';

export function CronParserTool() {
  const [cron, setCron] = useWorkspaceScopedState('cron_expr', '*/15 9-17 * * 1-5');
  const [timezone, setTimezone] = useWorkspaceScopedState<string>('cron_tz', 'UTC');
  const [runCount, setRunCount] = useWorkspaceScopedState<number>('cron_count', 5);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
    if (inputRef.current && inputRef.current.value && inputRef.current.value !== cron) {
      setCron(inputRef.current.value);
    }
  }, []);

  const evaluation = useMemo(
    () =>
      mounted
        ? evaluateCronExpression(cron, {
            timezone,
            count: runCount,
          })
        : null,
    [cron, timezone, runCount, mounted]
  );

  const presets = [
    { label: 'Every 15 mins', val: '*/15 * * * *' },
    { label: 'Every 30s (6-field)', val: '*/30 * * * * *' },
    { label: 'Every hour', val: '0 * * * *' },
    { label: 'Daily at midnight', val: '0 0 * * *' },
    { label: 'Weekdays at 9am', val: '0 9 * * 1-5' },
    { label: '1st of every month', val: '0 0 1 * *' },
  ];

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label htmlFor="cron-expression-input" className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
            Cron Expression (5-Field Standard or 6-Field with Leading Seconds)
          </label>
          <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
            Supports * , - / ranges · Extended ?, L, W, # rejected
          </span>
        </div>
        <input
          ref={inputRef}
          id="cron-expression-input"
          data-hydrated={mounted ? 'true' : 'false'}
          type="text"
          value={cron}
          onChange={e => setCron(e.target.value)}
          className="w-full p-3 rounded-lg border border-n1-border bg-n1-surface-raised text-base sm:text-sm font-mono text-n1-accent-text focus:outline-none focus:border-n1-accent"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label htmlFor="cron-tz-select" className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">
              Evaluation Timezone
            </label>
            <select
              id="cron-tz-select"
              value={timezone}
              onChange={e => setTimezone(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-xs font-mono text-[var(--color-text-primary)]"
            >
              {CRON_TIMEZONE_OPTIONS.map(tz => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cron-count-select" className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">
              Upcoming Executions
            </label>
            <select
              id="cron-count-select"
              value={runCount}
              onChange={e => setRunCount(Number(e.target.value))}
              className="w-full p-2.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-xs font-mono text-[var(--color-text-primary)]"
            >
              <option value={5}>Next 5 runs</option>
              <option value={10}>Next 10 runs</option>
              <option value={20}>Next 20 runs</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-xs text-[var(--color-text-muted)] mr-1">Presets:</span>
          {presets.map(p => (
            <button
              key={p.val}
              type="button"
              onClick={() => setCron(p.val)}
              className="px-2.5 py-1 text-xs rounded-md bg-n1-surface-raised hover:bg-n1-accent-soft hover:text-n1-accent-text border border-n1-border-subtle transition-colors text-n1-text-secondary"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!evaluation ? (
        <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-xs font-mono text-[var(--color-text-muted)]">
          Calculating upcoming executions...
        </div>
      ) : evaluation.error ? (
        <div role="alert" className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-mono">
          {evaluation.error}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Plain English Schedule ({evaluation.fieldCount}-Field)
            </h4>
            <p className="text-sm font-medium text-n1-success-text font-mono leading-relaxed">
              {evaluation.description}
            </p>
            <p className="text-[11px] font-mono text-[var(--color-text-muted)]">
              Active Zone: {evaluation.timezoneUsed}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Next {evaluation.nextRuns.length} Real Executions ({evaluation.timezoneUsed} &amp; UTC)
            </h4>
            <div className="space-y-1.5 font-mono text-xs text-n1-accent-text max-h-72 overflow-y-auto">
              {evaluation.nextRuns.map((r, idx) => (
                <div key={idx} className="p-2 rounded bg-n1-surface-raised flex flex-col gap-0.5">
                  <span className="text-n1-tools">{r.formattedInZone}</span>
                  <span className="text-[10px] text-[var(--color-text-muted)]">
                    UTC: {r.isoUtc} · Local: {r.formattedLocal}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
