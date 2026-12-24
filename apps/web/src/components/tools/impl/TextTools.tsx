'use client';

import React, { useState, useMemo } from 'react';
import { Button } from '../../ui/Button';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';
import {
  analyzeCharacterMetrics,
  analyzeWordStats,
  cleanTextMultilingual,
  convertMultilingualCases,
} from '../../../lib/text-and-time';
import { computeStructuredLineDiff } from '../../../lib/developer-studio/utilities-engine';

// ── 1. Word Counter ─────────────────────────────────────────────────────────
export function WordCounterTool() {
  const [text, setText] = useWorkspaceScopedState(
    'word_counter_text',
    'N1 pairs browser-local utilities and studios (including File Studio AES-256-GCM encryption) with temporary server-mediated Drop sharing and no tracking or user accounts.'
  );

  useIncomingToolHandoff('word-counter', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload);
    }
  });

  const stats = useMemo(() => analyzeWordStats(text), [text]);

  return (
    <div className="space-y-6">
      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <span className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
            Words
          </span>
          <span className="text-2xl sm:text-3xl font-bold text-n1-accent-text font-mono">
            {stats.wordCount}
          </span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <span className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
            Characters
          </span>
          <span className="text-2xl sm:text-3xl font-bold text-n1-text-primary font-mono">
            {stats.charsWithSpaces}
          </span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <span className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
            Sentences
          </span>
          <span className="text-2xl sm:text-3xl font-bold text-n1-success-text font-mono">
            {stats.sentences}
          </span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <span className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
            Reading Time
          </span>
          <span className="text-2xl sm:text-3xl font-bold text-n1-warning-text font-mono">
            {stats.wordCount === 0
              ? '0 min'
              : stats.wordCount < 200
              ? '< 1 min'
              : `~${stats.readingMinutes} min`}
          </span>
          <span className="block text-[10px] text-n1-text-muted mt-0.5">~200 words/min</span>
        </div>

        <div className="col-span-2 sm:col-span-1 p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <span className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
            Speaking Time
          </span>
          <span className="text-2xl sm:text-3xl font-bold text-n1-info-text font-mono">
            {stats.wordCount === 0
              ? '0 min'
              : stats.wordCount < 130
              ? '< 1 min'
              : `~${stats.speakingMinutes} min`}
          </span>
          <span className="block text-[10px] text-n1-text-muted mt-0.5">~130 words/min</span>
        </div>
      </div>

      {/* Editor */}
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] flex items-center justify-between text-xs text-[var(--color-text-secondary)] font-semibold">
          <span>INPUT TEXT</span>
          <div className="flex items-center gap-3 text-[11px] text-[var(--color-text-muted)] font-mono">
            <span>No spaces: {stats.charsWithoutSpaces}</span>
            <span>Paragraphs: {stats.paragraphs}</span>
            <button
              type="button"
              onClick={() =>
                clipboardStore.addTextItem({
                  text,
                  type: 'text',
                  title: `Word Count (${stats.wordCount} words)`,
                  source: 'tool-output',
                  sourceLabel: 'Word Counter',
                })
              }
              className="text-n1-accent-text hover:underline cursor-pointer"
            >
              + Shelf
            </button>
          </div>
        </div>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Type or paste text to analyze..."
          className="w-full h-80 p-4 bg-transparent text-sm text-[var(--color-text-primary)] resize-none focus:outline-none leading-relaxed"
          spellCheck={false}
        />
      </div>
    </div>
  );
}

// ── 2. Character Counter ────────────────────────────────────────────────────
export function CharacterCounterTool() {
  const [text, setText] = useWorkspaceScopedState<string>(
    'char_counter_text',
    'Password123! With Special #Symbols and Spaces.'
  );

  useIncomingToolHandoff('character-counter', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload);
    }
  });

  const metrics = useMemo(() => analyzeCharacterMetrics(text), [text]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Characters', val: metrics.total, color: 'text-n1-accent-text' },
          { label: 'Letters', val: metrics.letters, color: 'text-n1-info-text' },
          { label: 'Digits', val: metrics.digits, color: 'text-n1-success-text' },
          { label: 'Spaces', val: metrics.spaces, color: 'text-n1-warning-text' },
          { label: 'Punctuation', val: metrics.punctuation, color: 'text-n1-duel' },
          { label: 'UTF-8 Bytes', val: metrics.utf8Bytes, color: 'text-n1-text-primary' },
        ].map(m => (
          <div key={m.label} className="p-3.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
            <span className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider block mb-1">
              {m.label}
            </span>
            <span className={`text-xl sm:text-2xl font-bold font-mono ${m.color}`}>
              {m.val}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-n1-text-muted">
        Characters are counted by grapheme cluster (user-perceived characters across Latin, Telugu, Hindi, and emoji); UTF-16 code units: {metrics.codeUnits}, symbols/other: {metrics.symbolsAndOther}.
      </p>

      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Type or paste text to count characters..."
          className="w-full h-72 p-4 bg-transparent text-sm font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
          spellCheck={false}
        />
      </div>
    </div>
  );
}

// ── 3. Case Converter ───────────────────────────────────────────────────────
export function CaseConverterTool() {
  const [text, setText] = useWorkspaceScopedState<string>(
    'case_converter_text',
    'the quick BROWN fox jumps OVER the Lazy Dog'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useIncomingToolHandoff('case-converter', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload);
    }
  });

  const conversions = useMemo(() => convertMultilingualCases(text), [text]);

  const copyVal = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Input Text
        </label>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Enter text to convert case..."
          className="w-full h-24 p-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-n1-accent"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {Object.entries(conversions).map(([name, result]) => (
          <div
            key={name}
            className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-2 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-n1-accent-text uppercase tracking-wider">
                {name}
              </span>
              <button
                onClick={() => copyVal(name, result)}
                className="text-xs text-n1-text-secondary hover:text-n1-text-primary px-2 py-0.5 rounded bg-n1-surface-raised border border-n1-border-subtle"
              >
                {copiedKey === name ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-xs font-mono text-[var(--color-text-primary)] break-all select-all pt-1">
              {result}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 4. Duplicate Line Remover ───────────────────────────────────────────────
export function DuplicateLinesTool() {
  const [input, setInput] = useWorkspaceScopedState<string>(
    'dup_lines_input',
    'apple\nbanana\norange\napple\nbanana\ngrape\nwatermelon\norange'
  );
  const [caseSensitive, setCaseSensitive] = useWorkspaceScopedState<boolean>('dup_lines_case', false);
  const [sortAlphabetical, setSortAlphabetical] = useWorkspaceScopedState<boolean>('dup_lines_sort', false);
  const [trimWhitespace, setTrimWhitespace] = useWorkspaceScopedState<boolean>('dup_lines_trim', true);
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('duplicate-lines', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  const { output, originalCount, uniqueCount } = useMemo(() => {
    let lines = input.split(/\r?\n/);
    const orig = lines.length;

    if (trimWhitespace) {
      lines = lines.map(l => l.trim()).filter(Boolean);
    }

    const seen = new Set<string>();
    const unique: string[] = [];

    for (const line of lines) {
      const key = caseSensitive ? line : line.toLocaleLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(line);
      }
    }

    if (sortAlphabetical) {
      unique.sort((a, b) => a.localeCompare(b));
    }

    return {
      output: unique.join('\n'),
      originalCount: orig,
      uniqueCount: unique.length,
    };
  }, [input, caseSensitive, sortAlphabetical, trimWhitespace]);

  return (
    <div className="space-y-4">
      {/* Control bar */}
      <div className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-secondary)]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={e => setCaseSensitive(e.target.checked)}
              className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>Case Sensitive</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sortAlphabetical}
              onChange={e => setSortAlphabetical(e.target.checked)}
              className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>Sort A-Z</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={trimWhitespace}
              onChange={e => setTrimWhitespace(e.target.checked)}
              className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>Trim Whitespace</span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-[var(--color-text-muted)]">
            Removed {originalCount - uniqueCount} duplicates
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(output);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? 'Copied!' : 'Copy Unique Lines'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            INPUT LIST ({originalCount} lines)
          </div>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            className="w-full h-80 p-4 bg-transparent text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
            spellCheck={false}
          />
        </div>

        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-emerald-400">
            DEDUPLICATED OUTPUT ({uniqueCount} lines)
          </div>
          <textarea
            readOnly
            value={output}
            className="w-full h-80 p-4 bg-transparent text-xs font-mono text-n1-tools resize-none focus:outline-none"
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  );
}

// ── 5. Text Cleaner ─────────────────────────────────────────────────────────
export function TextCleanerTool() {
  const [text, setText] = useWorkspaceScopedState<string>(
    'cleaner_text',
    '<p>Hello <b>World</b>!   Here is   an example with extra    spaces.\n\n\nAnd multiple blank lines with emojis 😊🔥!</p>'
  );
  const [stripHtml, setStripHtml] = useWorkspaceScopedState<boolean>('cleaner_html', true);
  const [normalizeSpaces, setNormalizeSpaces] = useWorkspaceScopedState<boolean>('cleaner_spaces', true);
  const [removeBlankLines, setRemoveBlankLines] = useWorkspaceScopedState<boolean>('cleaner_blank', true);
  const [removeEmojis, setRemoveEmojis] = useWorkspaceScopedState<boolean>('cleaner_emoji', false);
  const [straightQuotes, setStraightQuotes] = useWorkspaceScopedState<boolean>('cleaner_quotes', true);
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('text-cleaner', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload);
    }
  });

  const cleaned = useMemo(
    () =>
      cleanTextMultilingual(text, {
        stripHtml,
        normalizeSpaces,
        removeBlankLines,
        removeEmojis,
        straightQuotes,
      }),
    [text, stripHtml, normalizeSpaces, removeBlankLines, removeEmojis, straightQuotes]
  );

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface flex flex-wrap items-center gap-4 text-xs text-n1-text-secondary">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={stripHtml}
            onChange={e => setStripHtml(e.target.checked)}
            className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
          />
          <span>Strip HTML Tags</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={normalizeSpaces}
            onChange={e => setNormalizeSpaces(e.target.checked)}
            className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
          />
          <span>Normalize Whitespace</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={removeBlankLines}
            onChange={e => setRemoveBlankLines(e.target.checked)}
            className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
          />
          <span>Remove Blank Lines</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={straightQuotes}
            onChange={e => setStraightQuotes(e.target.checked)}
            className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
          />
          <span>Straight Quotes</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={removeEmojis}
            onChange={e => setRemoveEmojis(e.target.checked)}
            className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
          />
          <span>Remove Emojis</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex flex-col rounded-xl border border-n1-border-subtle bg-n1-surface overflow-hidden">
          <div className="px-4 py-2.5 bg-n1-surface-raised border-b border-n1-border-subtle text-xs font-semibold text-n1-text-secondary">
            RAW TEXT
          </div>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            className="w-full h-80 p-4 bg-transparent text-xs font-mono text-n1-text-primary resize-none focus:outline-none"
          />
        </div>

        <div className="flex flex-col rounded-xl border border-n1-border-subtle bg-n1-surface overflow-hidden">
          <div className="px-4 py-2.5 bg-n1-surface-raised border-b border-n1-border-subtle flex items-center justify-between text-xs font-semibold text-n1-tools">
            <span>CLEANED TEXT</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(cleaned);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="text-[11px] text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <textarea
            readOnly
            value={cleaned}
            className="w-full h-80 p-4 bg-transparent text-xs font-mono text-n1-tools resize-none focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}

// ── 6. Text Diff Checker ────────────────────────────────────────────────────
export function TextDiffTool() {
  const [original, setOriginal] = useWorkspaceScopedState<string>(
    'diff_original',
    'The quick brown fox jumps over the lazy dog.\nN1 is a private platform.\nVersion 1.0.0.'
  );
  const [modified, setModified] = useWorkspaceScopedState<string>(
    'diff_modified',
    'The fast brown fox jumps over the sleepy dog.\nN1 is a zero-budget private platform.\nVersion 2.0.0.'
  );

  useIncomingToolHandoff('text-diff', handoff => {
    if (handoff.textPayload !== undefined) {
      setModified(handoff.textPayload);
    }
  });

  const diffResult = useMemo(() => {
    try {
      return { ok: true as const, data: computeStructuredLineDiff(original, modified) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [original, modified]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            ORIGINAL TEXT
          </div>
          <textarea
            aria-label="Original text"
            value={original}
            onChange={e => setOriginal(e.target.value)}
            className="w-full h-48 p-4 bg-transparent text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
          />
        </div>

        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            MODIFIED TEXT
          </div>
          <textarea
            aria-label="Modified text"
            value={modified}
            onChange={e => setModified(e.target.value)}
            className="w-full h-48 p-4 bg-transparent text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
          />
        </div>
      </div>

      {/* Visual Diff View */}
      {!diffResult.ok ? (
        <div role="alert" className="p-4 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
          {diffResult.error}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)] flex flex-wrap items-center justify-between gap-2">
            <span>LINE-BY-LINE COMPARISON</span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
              <span className="text-n1-success-text">
                +{diffResult.data.addedLines} addition{diffResult.data.addedLines === 1 ? '' : 's'}
              </span>
              <span className="text-n1-error-text">
                −{diffResult.data.removedLines} removal{diffResult.data.removedLines === 1 ? '' : 's'}
              </span>
              <span className="text-n1-text-muted">
                {diffResult.data.unchangedLines} unchanged
              </span>
            </div>
          </div>

          <div className="p-3 font-mono text-xs divide-y divide-[var(--color-border-subtle)]/40 max-h-96 overflow-auto">
            {diffResult.data.rows.length === 0 ? (
              <div className="py-6 text-center text-n1-text-muted">
                Both inputs are empty — nothing to compare.
              </div>
            ) : (
              diffResult.data.rows.map((line, idx) => (
                <div key={idx} className="py-1 flex items-start gap-2 min-w-0">
                  <span className="w-7 text-[var(--color-text-muted)] select-none text-right shrink-0">
                    {line.origNum ?? ''}
                  </span>
                  <span className="w-7 text-[var(--color-text-muted)] select-none text-right shrink-0">
                    {line.modNum ?? ''}
                  </span>
                  {line.type === 'same' && (
                    <div className="flex-1 min-w-0 whitespace-pre-wrap break-words text-[var(--color-text-secondary)] pl-2">
                      {line.text === '' ? '\u00A0' : line.text}
                    </div>
                  )}
                  {line.type === 'removed' && (
                    <div className="flex-1 min-w-0 whitespace-pre-wrap break-words p-1 rounded bg-n1-error-soft text-n1-error-text border-l-2 border-n1-error pl-2">
                      − {line.text === '' ? '(blank line)' : line.text}
                    </div>
                  )}
                  {line.type === 'added' && (
                    <div className="flex-1 min-w-0 whitespace-pre-wrap break-words p-1 rounded bg-n1-success-soft text-n1-success-text border-l-2 border-n1-success pl-2">
                      + {line.text === '' ? '(blank line)' : line.text}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 8. URL Slug Generator ───────────────────────────────────────────────────
export function SlugGeneratorTool() {
  const [title, setTitle] = useWorkspaceScopedState<string>(
    'slug_title',
    'N1: Privacy-First Ephemeral Sharing & Modern Developer Toolbox 2026!'
  );
  const [separator, setSeparator] = useWorkspaceScopedState<'-' | '_'>('slug_sep', '-');
  const [asciiOnly, setAsciiOnly] = useWorkspaceScopedState<boolean>('slug_ascii_only', false);
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('slug-generator', handoff => {
    if (handoff.textPayload !== undefined) {
      setTitle(handoff.textPayload);
    }
  });

  const slugResult = useMemo(() => {
    const normalized = title.normalize('NFC').toLowerCase().trim();
    const unicodeSlug = normalized
      .replace(/[^\p{L}\p{M}\p{N}\s-]+/gu, '')
      .replace(/[\s_-]+/g, separator)
      .replace(new RegExp(`^${separator}+|${separator}+$`, 'g'), '');

    if (!asciiOnly) {
      return { value: unicodeSlug, droppedNonAscii: false };
    }

    const asciiSlug = normalized
      .replace(/[^a-z0-9\s-]+/g, '')
      .replace(/[\s_-]+/g, separator)
      .replace(new RegExp(`^${separator}+|${separator}+$`, 'g'), '');

    return {
      value: asciiSlug,
      droppedNonAscii: asciiSlug !== unicodeSlug,
    };
  }, [title, separator, asciiOnly]);

  const slug = slugResult.value;

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <label htmlFor="slug-input" className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Input Title or Heading
        </label>
        <input
          id="slug-input"
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Enter title to generate slug..."
          className="w-full p-3 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-base sm:text-sm text-n1-text-primary focus:outline-none focus:border-n1-accent"
        />

        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-secondary)]">
          <span className="font-medium">Separator:</span>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="sep"
              checked={separator === '-'}
              onChange={() => setSeparator('-')}
              className="text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>Hyphen ( - )</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="sep"
              checked={separator === '_'}
              onChange={() => setSeparator('_')}
              className="text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>Underscore ( _ )</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={asciiOnly}
              onChange={e => setAsciiOnly(e.target.checked)}
              className="accent-n1-accent"
            />
            <span>ASCII only (a–z, 0–9)</span>
          </label>
        </div>

        {slugResult.droppedNonAscii && (
          <p className="text-[11px] text-n1-warning-text">
            Non-ASCII characters were removed because ASCII-only mode is enabled. Turn it off to keep multilingual letters.
          </p>
        )}
      </div>

      <div className="p-5 rounded-xl border border-n1-accent-border bg-n1-accent-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span className="text-[11px] font-semibold text-n1-accent-text uppercase tracking-wider block mb-1">
            Generated URL Slug
          </span>
          {slug ? (
            <span className="text-base sm:text-lg font-mono font-bold text-n1-text-primary break-all select-all">
              {slug}
            </span>
          ) : (
            <span className="text-xs text-n1-text-secondary">
              No slug generated yet. Enter letters or numbers{asciiOnly ? ' (or turn off ASCII-only mode)' : ''}.
            </span>
          )}
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            if (!slug) return;
            navigator.clipboard.writeText(slug);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          disabled={!slug}
        >
          {copied ? 'Copied' : 'Copy Slug'}
        </Button>
      </div>
    </div>
  );
}
