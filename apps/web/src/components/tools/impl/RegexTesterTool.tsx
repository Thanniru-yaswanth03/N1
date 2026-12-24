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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const cancelRunRef = useRef<(() => void) | null>(null);

  const copyValue = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 1500);
  };

  // Safe React-rendered match highlighting (zero dangerouslySetInnerHTML)
  const highlightedSegments = React.useMemo(() => {
    if (!testString || matches.length === 0) return null;
    const segments: Array<{ key: string; text: string; matched: boolean; matchNum?: number }> = [];
    let cursor = 0;
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i]!;
      const len = typeof m.length === 'number' ? m.length : m.match.length;
      if (m.index < cursor) continue; // skip overlapping zero-width or nested cursor collision
      if (m.index > cursor) {
        segments.push({ key: `t-${cursor}`, text: testString.slice(cursor, m.index), matched: false });
      }
      if (len === 0) {
        segments.push({ key: `z-${i}-${m.index}`, text: '', matched: true, matchNum: i + 1 });
      } else {
        segments.push({
          key: `m-${i}-${m.index}`,
          text: testString.slice(m.index, m.index + len),
          matched: true,
          matchNum: i + 1,
        });
        cursor = m.index + len;
      }
    }
    if (cursor < testString.length) {
      segments.push({ key: `t-end-${cursor}`, text: testString.slice(cursor), matched: false });
    }
    return segments;
  }, [testString, matches]);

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
                <Badge variant="primary">
                  {matches.length} {matches.length === 1 ? 'match' : 'matches'}
                </Badge>
              </div>
            </div>
            <div className="p-4 space-y-2.5 max-h-96 overflow-y-auto font-mono text-xs">
              {matches.length === 0 ? (
                <div className="text-[var(--color-text-muted)] text-center py-12">No matches found.</div>
              ) : (
                matches.map((m, idx) => {
                  const matchLen = typeof m.length === 'number' ? m.length : m.match.length;
                  const captures = Array.isArray(m.captures) ? m.captures : [];
                  const namedEntries = m.groups ? Object.entries(m.groups) : [];
                  const copyId = `m-${idx}`;
                  return (
                    <div key={idx} className="p-2.5 rounded-lg bg-[var(--color-surface-raised)] border border-n1-border-subtle space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 break-all">
                          <span className="text-[11px] text-[var(--color-text-muted)] mr-2">
                            #{idx + 1} · index {m.index} · len {matchLen}:
                          </span>
                          <span className="text-n1-success-text font-semibold">
                            {m.match === '' ? '(zero-width match)' : m.match}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(copyId, m.match)}
                          className="text-[11px] text-n1-text-secondary hover:text-n1-text-primary px-2 py-0.5 rounded bg-n1-surface shrink-0 border border-n1-border-subtle cursor-pointer"
                        >
                          {copiedKey === copyId ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      {captures.length > 0 && (
                        <div className="pt-1.5 border-t border-n1-border-subtle/60 space-y-1">
                          <div className="text-[10px] uppercase tracking-wider text-n1-text-muted">
                            Capture Groups
                          </div>
                          {captures.map((cap, gi) => {
                            const gKey = `m-${idx}-g-${gi + 1}`;
                            return (
                              <div key={gKey} className="flex items-center justify-between gap-2 pl-2">
                                <div className="min-w-0 break-all">
                                  <span className="text-n1-text-muted mr-1.5">Group {gi + 1}:</span>
                                  {cap === undefined ? (
                                    <span className="italic text-n1-text-muted">(unmatched)</span>
                                  ) : cap === '' ? (
                                    <span className="italic text-n1-accent-text">&quot;&quot; (empty string)</span>
                                  ) : (
                                    <span className="text-n1-text-primary font-medium">{cap}</span>
                                  )}
                                </div>
                                {cap !== undefined && (
                                  <button
                                    type="button"
                                    onClick={() => copyValue(gKey, cap)}
                                    className="text-[10px] text-n1-text-muted hover:text-n1-text-primary px-1.5 py-0.5 rounded border border-n1-border-subtle shrink-0 cursor-pointer"
                                  >
                                    {copiedKey === gKey ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {namedEntries.length > 0 && (
                        <div className="pt-1.5 border-t border-n1-border-subtle/60 space-y-1">
                          <div className="text-[10px] uppercase tracking-wider text-n1-text-muted">
                            Named Groups
                          </div>
                          {namedEntries.map(([name, val]) => {
                            const nKey = `m-${idx}-n-${name}`;
                            return (
                              <div key={nKey} className="flex items-center justify-between gap-2 pl-2">
                                <div className="min-w-0 break-all">
                                  <span className="text-n1-accent-text mr-1.5">{name}:</span>
                                  {val === undefined ? (
                                    <span className="italic text-n1-text-muted">(unmatched)</span>
                                  ) : val === '' ? (
                                    <span className="italic text-n1-accent-text">&quot;&quot; (empty string)</span>
                                  ) : (
                                    <span className="text-n1-text-primary font-medium">{val}</span>
                                  )}
                                </div>
                                {val !== undefined && (
                                  <button
                                    type="button"
                                    onClick={() => copyValue(nKey, val)}
                                    className="text-[10px] text-n1-text-muted hover:text-n1-text-primary px-1.5 py-0.5 rounded border border-n1-border-subtle shrink-0 cursor-pointer"
                                  >
                                    {copiedKey === nKey ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {!error && highlightedSegments && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            MATCH HIGHLIGHTING
          </div>
          <pre className="p-4 text-xs font-mono whitespace-pre-wrap break-words leading-relaxed text-n1-text-primary max-h-56 overflow-auto">
            {highlightedSegments.map(seg =>
              seg.matched ? (
                seg.text === '' ? (
                  <span
                    key={seg.key}
                    title={`Zero-width match #${seg.matchNum}`}
                    className="inline-block w-0.5 h-3.5 align-middle bg-n1-accent mx-px"
                  />
                ) : (
                  <mark
                    key={seg.key}
                    title={`Match #${seg.matchNum}`}
                    className="rounded px-0.5 bg-n1-accent-soft text-n1-text-primary border border-n1-accent-border"
                  >
                    {seg.text}
                  </mark>
                )
              ) : (
                <React.Fragment key={seg.key}>{seg.text}</React.Fragment>
              )
            )}
          </pre>
        </div>
      )}
    </div>
  );
}
