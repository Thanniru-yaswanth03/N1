'use client';

import React, { useState, useMemo } from 'react';
import { Button } from '../../ui/Button';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';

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

  const stats = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
    const charsWithSpaces = text.length;
    const charsWithoutSpaces = text.replace(/\s+/g, '').length;
    const sentences = trimmed ? (trimmed.match(/[^.!?]+[.!?]+(\s|$)/g) || [trimmed]).length : 0;
    const paragraphs = trimmed ? trimmed.split(/\n+/).filter(Boolean).length : 0;

    // Reading speed: ~200 wpm; Speaking speed: ~130 wpm
    const readingMinutes = Math.ceil(words.length / 200);
    const speakingMinutes = Math.ceil(words.length / 130);

    return {
      wordCount: words.length,
      charsWithSpaces,
      charsWithoutSpaces,
      sentences,
      paragraphs,
      readingMinutes: readingMinutes || 1,
      speakingMinutes: speakingMinutes || 1,
    };
  }, [text]);

  return (
    <div className="space-y-6">
      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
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
            ~{stats.readingMinutes}m
          </span>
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

  const metrics = useMemo(() => {
    let letters = 0;
    let digits = 0;
    let spaces = 0;
    let punctuation = 0;
    let specials = 0;

    for (const char of text) {
      if (/[a-zA-Z]/.test(char)) letters++;
      else if (/[0-9]/.test(char)) digits++;
      else if (/\s/.test(char)) spaces++;
      else if (/[.,/#!$%^&*;:{}=\-_`~()]/.test(char)) punctuation++;
      else specials++;
    }

    const utf8Bytes = new TextEncoder().encode(text).length;

    return {
      total: text.length,
      letters,
      digits,
      spaces,
      punctuation,
      specials,
      utf8Bytes,
    };
  }, [text]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Chars', val: metrics.total, color: 'text-n1-accent-text' },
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

  const conversions = useMemo(() => {
    const raw = text.trim();
    if (!raw) return {};

    const words = raw.split(/[\s_-]+/).filter(Boolean);

    const upper = raw.toUpperCase();
    const lower = raw.toLowerCase();

    const title = words
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');

    const sentence = raw
      .toLowerCase()
      .replace(/(^\s*\w|[.!?]\s*\w)/g, c => c.toUpperCase());

    const camel = words
      .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
      .join('');

    const pascal = words
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join('');

    const snake = words.map(w => w.toLowerCase()).join('_');
    const constant = words.map(w => w.toUpperCase()).join('_');
    const kebab = words.map(w => w.toLowerCase()).join('-');
    const dot = words.map(w => w.toLowerCase()).join('.');

    return {
      'UPPERCASE': upper,
      'lowercase': lower,
      'Title Case': title,
      'Sentence case': sentence,
      'camelCase': camel,
      'PascalCase': pascal,
      'snake_case': snake,
      'CONSTANT_CASE': constant,
      'kebab-case': kebab,
      'dot.case': dot,
    };
  }, [text]);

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
          className="w-full h-24 p-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-purple-500"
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
    let lines = input.split('\n');
    const orig = lines.length;

    if (trimWhitespace) {
      lines = lines.map(l => l.trim()).filter(Boolean);
    }

    const seen = new Set<string>();
    const unique: string[] = [];

    for (const line of lines) {
      const key = caseSensitive ? line : line.toLowerCase();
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
              className="rounded border-[var(--color-border)] text-purple-600 focus:ring-purple-500"
            />
            <span>Case Sensitive</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sortAlphabetical}
              onChange={e => setSortAlphabetical(e.target.checked)}
              className="rounded border-[var(--color-border)] text-purple-600 focus:ring-purple-500"
            />
            <span>Sort A-Z</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={trimWhitespace}
              onChange={e => setTrimWhitespace(e.target.checked)}
              className="rounded border-[var(--color-border)] text-purple-600 focus:ring-purple-500"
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

  useIncomingToolHandoff('text-cleaner', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload);
    }
  });

  const cleaned = useMemo(() => {
    let res = text;
    if (stripHtml) {
      res = res.replace(/<[^>]*>?/gm, '');
    }
    if (straightQuotes) {
      res = res.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    }
    if (removeEmojis) {
      res = res.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
    }
    if (normalizeSpaces) {
      res = res.replace(/[ \t]+/g, ' ');
    }
    if (removeBlankLines) {
      res = res.split('\n').filter(l => l.trim().length > 0).join('\n');
    }
    return res;
  }, [text, stripHtml, normalizeSpaces, removeBlankLines, removeEmojis, straightQuotes]);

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
              onClick={() => navigator.clipboard.writeText(cleaned)}
              className="text-[11px] text-n1-text-secondary hover:text-n1-text-primary"
            >
              Copy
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

  const diffLines = useMemo(() => {
    const origLines = original.split('\n');
    const modLines = modified.split('\n');
    const max = Math.max(origLines.length, modLines.length);
    const result: Array<{ type: 'same' | 'added' | 'removed' | 'modified'; orig?: string; mod?: string; num: number }> = [];

    for (let i = 0; i < max; i++) {
      const o = origLines[i];
      const m = modLines[i];
      if (o === m) {
        result.push({ type: 'same', orig: o, mod: m, num: i + 1 });
      } else if (o !== undefined && m === undefined) {
        result.push({ type: 'removed', orig: o, num: i + 1 });
      } else if (o === undefined && m !== undefined) {
        result.push({ type: 'added', mod: m, num: i + 1 });
      } else {
        result.push({ type: 'modified', orig: o, mod: m, num: i + 1 });
      }
    }
    return result;
  }, [original, modified]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            ORIGINAL TEXT
          </div>
          <textarea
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
            value={modified}
            onChange={e => setModified(e.target.value)}
            className="w-full h-48 p-4 bg-transparent text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
          />
        </div>
      </div>

      {/* Visual Diff View */}
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)] flex items-center justify-between">
          <span>LINE-BY-LINE COMPARISON</span>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">+ Additions</span>
            <span className="text-rose-400">- Removals</span>
          </div>
        </div>

        <div className="p-3 font-mono text-xs divide-y divide-[var(--color-border-subtle)]/40 max-h-96 overflow-y-auto">
          {diffLines.map(line => (
            <div key={line.num} className="py-1 flex items-start gap-3">
              <span className="w-8 text-[var(--color-text-muted)] select-none text-right">{line.num}</span>
              {line.type === 'same' && (
                <div className="text-[var(--color-text-secondary)] pl-2">{line.orig}</div>
              )}
              {line.type === 'modified' && (
                <div className="flex-1 space-y-1">
                  <div className="p-1 rounded bg-n1-error-soft text-n1-error-text border-l-2 border-n1-error pl-2">
                    - {line.orig}
                  </div>
                  <div className="p-1 rounded bg-n1-success-soft text-n1-success-text border-l-2 border-n1-success pl-2">
                    + {line.mod}
                  </div>
                </div>
              )}
              {line.type === 'removed' && (
                <div className="flex-1 p-1 rounded bg-n1-error-soft text-n1-error-text border-l-2 border-n1-error pl-2">
                  - {line.orig}
                </div>
              )}
              {line.type === 'added' && (
                <div className="flex-1 p-1 rounded bg-n1-success-soft text-n1-success-text border-l-2 border-n1-success pl-2">
                  + {line.mod}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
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
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('slug-generator', handoff => {
    if (handoff.textPayload !== undefined) {
      setTitle(handoff.textPayload);
    }
  });

  const slug = useMemo(() => {
    return title
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, separator)
      .replace(/^-+|-+$/g, '');
  }, [title, separator]);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Input Title or Heading
        </label>
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Enter title to generate slug..."
          className="w-full p-3 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-base sm:text-sm text-n1-text-primary focus:outline-none focus:border-n1-accent"
        />

        <div className="flex items-center gap-4 text-xs text-[var(--color-text-secondary)]">
          <span className="font-medium">Separator:</span>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="sep"
              checked={separator === '-'}
              onChange={() => setSeparator('-')}
              className="text-purple-600 focus:ring-purple-500"
            />
            <span>Hyphen ( - )</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="sep"
              checked={separator === '_'}
              onChange={() => setSeparator('_')}
              className="text-purple-600 focus:ring-purple-500"
            />
            <span>Underscore ( _ )</span>
          </label>
        </div>
      </div>

      <div className="p-5 rounded-xl border border-n1-accent-border bg-n1-accent-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span className="text-[11px] font-semibold text-n1-accent-text uppercase tracking-wider block mb-1">
            Generated URL Slug
          </span>
          <span className="text-base sm:text-lg font-mono font-bold text-n1-text-primary break-all select-all">
            {slug || '...'}
          </span>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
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
