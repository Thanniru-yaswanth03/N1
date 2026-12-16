'use client';

import React, { useMemo, useRef } from 'react';
import { cn } from '../../lib/utils';

export type CodeSyntaxLanguage =
  | 'json'
  | 'yaml'
  | 'toml'
  | 'xml'
  | 'sql'
  | 'javascript'
  | 'html'
  | 'css'
  | 'mermaid'
  | 'env'
  | 'text';

interface CodeEditorSurfaceProps {
  id?: string;
  label: string;
  value: string;
  onChange?: (next: string) => void;
  language?: CodeSyntaxLanguage;
  readOnly?: boolean;
  placeholder?: string;
  minHeightClass?: string;
  ariaLabel?: string;
  className?: string;
}

const MAX_HIGHLIGHT_CHARS = 80_000;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightLineTokens(raw: string, language: CodeSyntaxLanguage): string {
  if (raw.length > MAX_HIGHLIGHT_CHARS || language === 'text') {
    return escapeHtml(raw);
  }

  let escaped = escapeHtml(raw);
  if (language === 'json' || language === 'javascript') {
    escaped = escaped.replace(
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null|const|let|var|function|return|if|else|for|while|try|catch|async|await|import|export|from|new|throw|typeof)\b|\b(-?\d+(?:\.\d+)?)\b|(\/\/.*$)/gm,
      (match, strLit, colon, kw, num, comment) => {
        if (comment) return `<span class="text-n1-text-muted italic">${comment}</span>`;
        if (strLit) {
          return colon
            ? `<span class="text-n1-accent-text">${strLit}</span>${colon}`
            : `<span class="text-emerald-400 light:text-emerald-700">${strLit}</span>`;
        }
        if (kw) return `<span class="text-amber-400 light:text-amber-700 font-semibold">${kw}</span>`;
        if (num) return `<span class="text-sky-400 light:text-sky-700">${num}</span>`;
        return match;
      }
    );
    return escaped;
  }

  if (language === 'sql') {
    return escaped.replace(
      /('(?:''|[^'])*')|(--.*$)|\b(SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|VIEW|INDEX|IF|NOT|EXISTS|PRIMARY|KEY|AUTOINCREMENT|INTEGER|TEXT|REAL|BLOB|UNIQUE|DEFAULT|NULL|ORDER|BY|ASC|DESC|GROUP|HAVING|LIMIT|JOIN|LEFT|INNER|ON|AS|AND|OR|COUNT|SUM|AVG|MIN|MAX|PRAGMA|DROP|ALTER)\b|\b(\d+(?:\.\d+)?)\b/gim,
      (match, strLit, comment, kw, num) => {
        if (comment) return `<span class="text-n1-text-muted italic">${comment}</span>`;
        if (strLit) return `<span class="text-emerald-400 light:text-emerald-700">${strLit}</span>`;
        if (kw) return `<span class="text-n1-accent-text font-semibold">${kw}</span>`;
        if (num) return `<span class="text-sky-400 light:text-sky-700">${num}</span>`;
        return match;
      }
    );
  }

  if (language === 'yaml' || language === 'toml' || language === 'env') {
    return escaped.replace(
      /(#.*$)|^([A-Za-z0-9_.-]+)(\s*[:=])|("(?:\\.|[^"\\])*")|\b(true|false|null)\b/gm,
      (match, comment, key, sep, strLit, kw) => {
        if (comment) return `<span class="text-n1-text-muted italic">${comment}</span>`;
        if (key) return `<span class="text-n1-accent-text font-medium">${key}</span>${sep}`;
        if (strLit) return `<span class="text-emerald-400 light:text-emerald-700">${strLit}</span>`;
        if (kw) return `<span class="text-amber-400 light:text-amber-700">${kw}</span>`;
        return match;
      }
    );
  }

  if (language === 'xml' || language === 'html') {
    return escaped.replace(
      /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?[A-Za-z_][\w:.-]*)|(\/?&gt;)/g,
      (match, comment, tag, close) => {
        if (comment) return `<span class="text-n1-text-muted italic">${comment}</span>`;
        if (tag) return `<span class="text-n1-accent-text font-semibold">${tag}</span>`;
        if (close) return `<span class="text-n1-accent-text font-semibold">${close}</span>`;
        return match;
      }
    );
  }

  if (language === 'css') {
    return escaped.replace(
      /(\/\*[\s\S]*?\*\/)|([A-Za-z-]+)(\s*:)|(#[0-9a-fA-F]{3,8}\b|\b\d+(?:px|rem|em|%|deg|vh|vw|ms|s)?\b)/g,
      (match, comment, prop, colon, unit) => {
        if (comment) return `<span class="text-n1-text-muted italic">${comment}</span>`;
        if (prop) return `<span class="text-n1-accent-text">${prop}</span>${colon}`;
        if (unit) return `<span class="text-sky-400 light:text-sky-700">${unit}</span>`;
        return match;
      }
    );
  }

  return escaped;
}

/**
 * Lazy-loaded lightweight syntax-highlighted editor with line gutter, scroll sync,
 * Tab indentation (`2` spaces), and bounded highlight cap to prevent UI stalls on large inputs.
 */
export function CodeEditorSurface({
  id,
  label,
  value,
  onChange,
  language = 'text',
  readOnly = false,
  placeholder,
  minHeightClass = 'h-64',
  ariaLabel,
  className,
}: CodeEditorSurfaceProps) {
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lineCount = useMemo(() => {
    if (!value) return 1;
    let count = 1;
    for (let i = 0; i < value.length && count < 10_000; i++) {
      if (value.charCodeAt(i) === 10) count += 1;
    }
    return count;
  }, [value]);

  const highlightedHtml = useMemo(() => highlightLineTokens(value, language), [value, language]);

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = el.scrollTop;
      preRef.current.scrollLeft = el.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = el.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly || !onChange) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const isLarge = value.length > MAX_HIGHLIGHT_CHARS;

  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border border-n1-border bg-n1-surface overflow-hidden',
        className
      )}
    >
      <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex items-center justify-between gap-2 text-[11px] font-mono text-n1-text-secondary">
        <span className="font-semibold uppercase tracking-wider truncate">{label}</span>
        <span className="text-n1-text-muted shrink-0">
          {language.toUpperCase()} • {lineCount} ln{isLarge ? ' • plain mode' : ''}
        </span>
      </div>

      <div className={cn('relative flex w-full overflow-hidden font-mono text-xs leading-5', minHeightClass)}>
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-10 shrink-0 py-3 pr-2 text-right select-none overflow-hidden bg-n1-surface-recessed border-r border-n1-border-subtle text-n1-text-muted text-[11px] leading-5"
        >
          {Array.from({ length: Math.min(lineCount, 4000) }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          {!isLarge && (
            <pre
              ref={preRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 m-0 p-3 font-mono text-xs leading-5 text-n1-text-primary whitespace-pre-wrap break-words overflow-hidden"
              dangerouslySetInnerHTML={{ __html: `${highlightedHtml}\n` }}
            />
          )}
          <textarea
            id={id}
            aria-label={ariaLabel || label}
            value={value}
            readOnly={readOnly}
            placeholder={placeholder}
            onChange={e => onChange?.(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={cn(
              'relative z-10 w-full h-full p-3 bg-transparent font-mono text-xs leading-5 resize-none focus:outline-none whitespace-pre-wrap break-words overflow-auto',
              isLarge
                ? 'text-n1-text-primary'
                : 'text-transparent caret-n1-accent selection:bg-n1-accent-soft'
            )}
          />
        </div>
      </div>
    </div>
  );
}
