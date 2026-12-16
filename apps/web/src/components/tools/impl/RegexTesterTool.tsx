'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Badge } from '../../ui/Badge';
import {
  DEFAULT_REGEX_TIMEOUT_MS,
  RegexMatchItem,
  runRegexWithWorker,
} from '../../../lib/regex-runner';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';

export function RegexTesterTool() {
  const [pattern, setPattern] = useWorkspaceScopedState('regex_pattern', '[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\\.[a-zA-Z0-9-.]+');
  const [flags, setFlags] = useWorkspaceScopedState('regex_flags', { g: true, i: true, m: false, s: false, u: false, y: false });
  const [testString, setTestString] = useWorkspaceScopedState(
    'regex_sample',
    'Contact support at support@n1.io or security@company.org. You can also reach hello@example.com for inquiries.'
  );
  const [matches, setMatches] = useState<RegexMatchItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState<boolean>(false);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const cancelRunRef = useRef<(() => void) | null>(null);

  useIncomingToolHandoff('regex-tester', handoff => {
    if (handoff.textPayload !== undefined) {
      const payload = handoff.textPayload;
      if (!payload.includes('\n') && payload.length <= 160) {
        setPattern(payload);
      } else {
        setTestString(payload);
      }
    }
  });

  const activeFlags = Object.entries(flags)
    .filter(([_, v]) => v)
    .map(([k]) => k)
    .join('');

  useEffect(() => {
    cancelRunRef.current?.();
    if (!pattern) {
      setMatches([]);
      setError(null);
      setTruncated(false);
      setIsEvaluating(false);
      setElapsedMs(0);
      return;
    }

    let cancelled = false;
    setIsEvaluating(true);

    const { promise, cancel } = runRegexWithWorker(pattern, activeFlags, testString, {
      timeoutMs: DEFAULT_REGEX_TIMEOUT_MS,
      maxMatches: 1000,
    });
    cancelRunRef.current = cancel;

    promise.then(res => {
      if (cancelled) return;
      setMatches(res.matches);
      setError(res.error);
      setTruncated(Boolean(res.truncated));
      setElapsedMs(res.elapsedMs);
      setIsEvaluating(false);
    });

    return () => {
      cancelled = true;
      cancel();
    };
  }, [pattern, activeFlags, testString]);

  return (
    <div className="space-y-6">
      {/* Pattern & Flags */}
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <div>
          <label htmlFor="regex-pattern-input" className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-2">
            Regular Expression Pattern
          </label>
          <div className="flex items-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] overflow-hidden font-mono text-base sm:text-sm">
            <span className="px-3 text-[var(--color-text-muted)]">/</span>
            <input
              id="regex-pattern-input"
              type="text"
              value={pattern}
              onChange={e => setPattern(e.target.value)}
              className="flex-1 min-w-0 py-2 bg-transparent text-n1-accent-text focus:outline-none"
              placeholder="Enter regex pattern..."
            />
            <span className="px-3 text-[var(--color-text-muted)] shrink-0">/{activeFlags}</span>
          </div>
        </div>

        {/* Flags Checkboxes */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-mono text-[var(--color-text-secondary)]">
          {(
            [
              ['g', 'global (g)'],
              ['i', 'case-insensitive (i)'],
              ['m', 'multiline (m)'],
              ['s', 'dotAll (s)'],
              ['u', 'unicode (u)'],
              ['y', 'sticky (y)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={flags[key]}
                onChange={e => setFlags(f => ({ ...f, [key]: e.target.checked }))}
                className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
              />
              <span>{label}</span>
            </label>
          ))}
          {isEvaluating && (
            <button
              type="button"
              onClick={() => {
                cancelRunRef.current?.();
                setIsEvaluating(false);
                setError('Regex evaluation cancelled by user.');
              }}
              className="px-2.5 py-1 rounded bg-n1-error-soft text-n1-error-text border border-n1-error-border hover:bg-n1-error/20"
            >
              Cancel Execution
            </button>
          )}
        </div>
      </div>

      {error ? (
        <div role="alert" className="p-4 rounded-xl border border-n1-error-border bg-n1-error-soft text-n1-error-text text-xs font-mono">
          Regex Error: {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
              TEST STRING
            </div>
            <textarea
              aria-label="Regex test string"
              value={testString}
              onChange={e => setTestString(e.target.value)}
              className="w-full h-64 p-4 bg-transparent text-base sm:text-sm font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
              placeholder="Paste text to test matching against..."
              spellCheck={false}
            />
          </div>

          <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-2 flex-wrap text-xs font-semibold text-[var(--color-text-secondary)]">
              <span>
                MATCHES FOUND {elapsedMs > 0 ? `(${elapsedMs}ms)` : ''}
              </span>
              <div className="flex items-center gap-2">
                {truncated && <Badge variant="error">Capped at 1,000 matches</Badge>}
                <Badge variant="primary">{matches.length} matches</Badge>
              </div>
            </div>
            <div className="p-4 space-y-2 h-64 overflow-y-auto font-mono text-xs">
              {matches.length === 0 ? (
                <div className="text-[var(--color-text-muted)] text-center py-12">No matches found.</div>
              ) : (
                matches.map((m, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-[var(--color-surface-raised)] flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">
                      <span className="text-[11px] text-[var(--color-text-muted)] mr-2">#{idx + 1} at index {m.index}:</span>
                      <span className="text-n1-success-text font-semibold">
                        {m.match === '' ? '(zero-width match)' : m.match}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(m.match)}
                      className="text-[11px] text-n1-text-secondary hover:text-n1-text-primary px-2 py-0.5 rounded bg-n1-surface shrink-0 border border-n1-border-subtle"
                    >
                      Copy
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
