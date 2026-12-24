'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import {
  useWorkspaceInstanceMeta,
  useWorkspaceScopedState,
} from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';
import { formatJsonLossless } from '../../../lib/developer-studio/lossless-json';
import { formatSqlSafely } from '../../../lib/sql-formatter';
import { HTTP_STATUS_CODES } from '../../../lib/http-statuses';
import {
  formatDateToLocalDatetimeInput,
  getBrowserTimezoneLabel,
  parseEpochTimestampInput,
  parseLocalDatetimeInput,
} from '../../../lib/text-and-time';
// ── MD5 Pure Client-Side Implementation ──────────────────────────────────────
function md5(string: string): string {
  function rotateLeft(lValue: number, iShiftBits: number) {
    return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits));
  }
  function addUnsigned(lX: number, lY: number) {
    const lX8 = lX & 0x80000000;
    const lY8 = lY & 0x80000000;
    const lX4 = lX & 0x40000000;
    const lY4 = lY & 0x40000000;
    const lResult = (lX & 0x3fffffff) + (lY & 0x3fffffff);
    if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8;
    if (lX4 | lY4) {
      if (lResult & 0x40000000) return lResult ^ 0xc0000000 ^ lX8 ^ lY8;
      return lResult ^ 0x40000000 ^ lX8 ^ lY8;
    }
    return lResult ^ lX8 ^ lY8;
  }
  function F(x: number, y: number, z: number) { return (x & y) | (~x & z); }
  function G(x: number, y: number, z: number) { return (x & z) | (y & ~z); }
  function H(x: number, y: number, z: number) { return x ^ y ^ z; }
  function I(x: number, y: number, z: number) { return y ^ (x | ~z); }
  function FF(a: number, b: number, c: number, d: number, x: number, s: number, ac: number) {
    a = addUnsigned(a, addUnsigned(addUnsigned(F(b, c, d), x), ac));
    return addUnsigned(rotateLeft(a, s), b);
  }
  function GG(a: number, b: number, c: number, d: number, x: number, s: number, ac: number) {
    a = addUnsigned(a, addUnsigned(addUnsigned(G(b, c, d), x), ac));
    return addUnsigned(rotateLeft(a, s), b);
  }
  function HH(a: number, b: number, c: number, d: number, x: number, s: number, ac: number) {
    a = addUnsigned(a, addUnsigned(addUnsigned(H(b, c, d), x), ac));
    return addUnsigned(rotateLeft(a, s), b);
  }
  function II(a: number, b: number, c: number, d: number, x: number, s: number, ac: number) {
    a = addUnsigned(a, addUnsigned(addUnsigned(I(b, c, d), x), ac));
    return addUnsigned(rotateLeft(a, s), b);
  }
  function convertToWordArray(string: string) {
    let lWordCount;
    const lMessageLength = string.length;
    const lNumberOfWords_temp1 = lMessageLength + 8;
    const lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64;
    const lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16;
    const lWordArray = Array(lNumberOfWords - 1);
    let lBytePosition = 0;
    let lByteCount = 0;
    while (lByteCount < lMessageLength) {
      lWordCount = (lByteCount - (lByteCount % 4)) / 4;
      lBytePosition = (lByteCount % 4) * 8;
      lWordArray[lWordCount] = lWordArray[lWordCount] | (string.charCodeAt(lByteCount) << lBytePosition);
      lByteCount++;
    }
    lWordCount = (lByteCount - (lByteCount % 4)) / 4;
    lBytePosition = (lByteCount % 4) * 8;
    lWordArray[lWordCount] = lWordArray[lWordCount] | (0x80 << lBytePosition);
    lWordArray[lNumberOfWords - 2] = lMessageLength << 3;
    lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29;
    return lWordArray;
  }
  function wordToHex(lValue: number) {
    let WordToHexValue = '', WordToHexValue_temp = '', lByte, lCount;
    for (lCount = 0; lCount <= 3; lCount++) {
      lByte = (lValue >>> (lCount * 8)) & 255;
      WordToHexValue_temp = '0' + lByte.toString(16);
      WordToHexValue = WordToHexValue + WordToHexValue_temp.substr(WordToHexValue_temp.length - 2, 2);
    }
    return WordToHexValue;
  }
  const x = convertToWordArray(string);
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
  const S11 = 7, S12 = 12, S13 = 17, S14 = 22;
  const S21 = 5, S22 = 9, S23 = 14, S24 = 20;
  const S31 = 4, S32 = 11, S33 = 16, S34 = 23;
  const S41 = 6, S42 = 10, S43 = 15, S44 = 21;
  for (let k = 0; k < x.length; k += 16) {
    const AA = a, BB = b, CC = c, DD = d;
    a = FF(a, b, c, d, x[k + 0], S11, 0xd76aa478);
    d = FF(d, a, b, c, x[k + 1], S12, 0xe8c7b756);
    c = FF(c, d, a, b, x[k + 2], S13, 0x242070db);
    b = FF(b, c, d, a, x[k + 3], S14, 0xc1bdceee);
    a = FF(a, b, c, d, x[k + 4], S11, 0xf57c0faf);
    d = FF(d, a, b, c, x[k + 5], S12, 0x4787c62a);
    c = FF(c, d, a, b, x[k + 6], S13, 0xa8304613);
    b = FF(b, c, d, a, x[k + 7], S14, 0xfd469501);
    a = FF(a, b, c, d, x[k + 8], S11, 0x698098d8);
    d = FF(d, a, b, c, x[k + 9], S12, 0x8b44f7af);
    c = FF(c, d, a, b, x[k + 10], S13, 0xffff5bb1);
    b = FF(b, c, d, a, x[k + 11], S14, 0x895cd7be);
    a = FF(a, b, c, d, x[k + 12], S11, 0x6b901122);
    d = FF(d, a, b, c, x[k + 13], S12, 0xfd987193);
    c = FF(c, d, a, b, x[k + 14], S13, 0xa679438e);
    b = FF(b, c, d, a, x[k + 15], S14, 0x49b40821);
    a = GG(a, b, c, d, x[k + 1], S21, 0xf61e2562);
    d = GG(d, a, b, c, x[k + 6], S22, 0xc040b340);
    c = GG(c, d, a, b, x[k + 11], S23, 0x265e5a51);
    b = GG(b, c, d, a, x[k + 0], S24, 0xe9b6c7aa);
    a = GG(a, b, c, d, x[k + 5], S21, 0xd62f105d);
    d = GG(d, a, b, c, x[k + 10], S22, 0x2441453);
    c = GG(c, d, a, b, x[k + 15], S23, 0xd8a1e681);
    b = GG(b, c, d, a, x[k + 4], S24, 0xe7d3fbc8);
    a = GG(a, b, c, d, x[k + 9], S21, 0x21e1cde6);
    d = GG(d, a, b, c, x[k + 14], S22, 0xc33707d6);
    c = GG(c, d, a, b, x[k + 3], S23, 0xf4d50d87);
    b = GG(b, c, d, a, x[k + 8], S24, 0x455a14ed);
    a = GG(a, b, c, d, x[k + 13], S21, 0xa9e3e905);
    d = GG(d, a, b, c, x[k + 2], S22, 0xfcefa3f8);
    c = GG(c, d, a, b, x[k + 7], S23, 0x676f02d9);
    b = GG(b, c, d, a, x[k + 12], S24, 0x8d2a4c8a);
    a = HH(a, b, c, d, x[k + 5], S31, 0xfffa3942);
    d = HH(d, a, b, c, x[k + 8], S32, 0x8771f681);
    c = HH(c, d, a, b, x[k + 11], S33, 0x6d9d6122);
    b = HH(b, c, d, a, x[k + 14], S34, 0xfde5380c);
    a = HH(a, b, c, d, x[k + 1], S31, 0xa4beea44);
    d = HH(d, a, b, c, x[k + 4], S32, 0x4bdecfa9);
    c = HH(c, d, a, b, x[k + 7], S33, 0xf6bb4b60);
    b = HH(b, c, d, a, x[k + 10], S34, 0xbebfbc70);
    a = HH(a, b, c, d, x[k + 13], S31, 0x289b7ec6);
    d = HH(d, a, b, c, x[k + 0], S32, 0xeaa127fa);
    c = HH(c, d, a, b, x[k + 3], S33, 0xd4ef3085);
    b = HH(b, c, d, a, x[k + 6], S34, 0x4881d05);
    a = HH(a, b, c, d, x[k + 9], S31, 0xd9d4d039);
    d = HH(d, a, b, c, x[k + 12], S32, 0xe6db99e5);
    c = HH(c, d, a, b, x[k + 15], S33, 0x1fa27cf8);
    b = HH(b, c, d, a, x[k + 2], S34, 0xc4ac5665);
    a = II(a, b, c, d, x[k + 0], S41, 0xf4292244);
    d = II(d, a, b, c, x[k + 7], S42, 0x432aff97);
    c = II(c, d, a, b, x[k + 14], S43, 0xab9423a7);
    b = II(b, c, d, a, x[k + 5], S44, 0xfc93a039);
    a = II(a, b, c, d, x[k + 12], S41, 0x655b59c3);
    d = II(d, a, b, c, x[k + 3], S42, 0x8f0ccc92);
    c = II(c, d, a, b, x[k + 10], S43, 0xffeff47d);
    b = II(b, c, d, a, x[k + 1], S44, 0x85845dd1);
    a = II(a, b, c, d, x[k + 8], S41, 0x6fa87e4f);
    d = II(d, a, b, c, x[k + 15], S42, 0xfe2ce6e0);
    c = II(c, d, a, b, x[k + 6], S43, 0xa3014314);
    b = II(b, c, d, a, x[k + 13], S44, 0x4e0811a1);
    a = II(a, b, c, d, x[k + 4], S41, 0xf7537e82);
    d = II(d, a, b, c, x[k + 11], S42, 0xbd3af235);
    c = II(c, d, a, b, x[k + 2], S43, 0x2ad7d2bb);
    b = II(b, c, d, a, x[k + 9], S44, 0xeb86d391);
    a = addUnsigned(a, AA);
    b = addUnsigned(b, BB);
    c = addUnsigned(c, CC);
    d = addUnsigned(d, DD);
  }
  return (wordToHex(a) + wordToHex(b) + wordToHex(c) + wordToHex(d)).toLowerCase();
}

// ── 1. JSON Formatter & Validator ───────────────────────────────────────────

export function JsonFormatterTool() {
  const workspaceMeta = useWorkspaceInstanceMeta();
  const isNarrowPane = Boolean(workspaceMeta?.isNarrowPane);
  const [input, setInput] = useWorkspaceScopedState('json_input', '{\n  "name": "N1 Platform",\n  "privacy": "First",\n  "features": ["Drop", "Tools", "Zero-Budget"],\n  "active": true\n}');
  const [indent, setIndent] = useWorkspaceScopedState<2 | 4 | 'minify'>('json_indent', 2);
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('json-formatter', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  const { formatted, error, isValid, duplicateWarnings } = useMemo(() => {
    if (!input.trim()) {
      return { formatted: '', error: null, isValid: true, duplicateWarnings: [] };
    }
    const res = formatJsonLossless(input, indent);
    if (!res.ok) {
      return {
        formatted: '',
        error: res.error?.message || 'Invalid JSON syntax',
        isValid: false,
        duplicateWarnings: [],
      };
    }
    return {
      formatted: res.formatted,
      error: null,
      isValid: true,
      duplicateWarnings: res.duplicateWarnings,
    };
  }, [input, indent]);

  const handleCopy = () => {
    if (formatted) {
      navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!formatted) return;
    const blob = new Blob([formatted], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = indent === 'minify' ? 'formatted.min.json' : 'formatted.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)]">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="text-xs font-medium text-[var(--color-text-secondary)]">Format:</span>
          {([2, 4] as const).map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setIndent(n)}
              className={`px-2.5 py-1 text-xs rounded-md border font-mono transition-colors ${
                  indent === n
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-semibold'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
              }`}
            >
              {n} spaces
            </button>
          ))}
          <Button
            variant={indent === 'minify' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setIndent(prev => (prev === 'minify' ? 2 : 'minify'))}
            disabled={!isValid || !input.trim()}
          >
            Minify JSON
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {input.trim() && (
            <Badge variant={isValid ? 'success' : 'error'}>
              {isValid ? 'Valid JSON' : 'Syntax Error'}
            </Badge>
          )}
          {duplicateWarnings.length > 0 && (
            <Badge variant="warning">
              {duplicateWarnings.length} Duplicate Key{duplicateWarnings.length > 1 ? 's' : ''}
            </Badge>
          )}
          <Button variant="secondary" size="sm" onClick={() => setInput('')}>
            Clear
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!formatted}
            onClick={() => {
              if (!formatted) return;
              clipboardStore.addTextItem({
                text: formatted,
                type: 'json',
                title: indent === 'minify' ? 'Minified JSON' : 'Formatted JSON',
                source: 'tool-output',
                sourceLabel: 'JSON Formatter',
              });
            }}
          >
            + Shelf
          </Button>
          <Button variant="secondary" size="sm" onClick={handleDownload} disabled={!formatted}>
            Download
          </Button>
          <Button variant="primary" size="sm" onClick={handleCopy} disabled={!formatted}>
            {copied ? 'Copied!' : indent === 'minify' ? 'Copy Minified' : 'Copy Formatted'}
          </Button>
        </div>
      </div>

      {duplicateWarnings.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 space-y-1"
        >
          <p className="font-semibold">
            Duplicate object keys detected (all members preserved verbatim in output):
          </p>
          <ul className="list-disc pl-5 font-mono text-[11px]">
            {duplicateWarnings.slice(0, 6).map((w, idx) => (
              <li key={`${w.path}-${w.line}-${idx}`}>
                &ldquo;{w.key}&rdquo; at {w.path} (line {w.line}, col {w.column})
              </li>
            ))}
            {duplicateWarnings.length > 6 && (
              <li>...and {duplicateWarnings.length - 6} more duplicate key(s).</li>
            )}
          </ul>
        </div>
      )}

      {/* Editor Grid */}
      <div className={isNarrowPane ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
        {/* Input Pane */}
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] flex items-center justify-between text-xs font-semibold text-[var(--color-text-secondary)]">
            <span>INPUT JSON</span>
            <span className="font-mono text-[11px] text-[var(--color-text-muted)]">{input.length} chars</span>
          </div>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Paste raw or messy JSON here..."
            className="w-full h-96 p-4 bg-transparent text-sm font-mono text-[var(--color-text-primary)] resize-none focus:outline-none placeholder-[var(--color-text-muted)]"
            spellCheck={false}
          />
        </div>

        {/* Output Pane */}
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] flex items-center justify-between text-xs font-semibold text-[var(--color-text-secondary)]">
            <span>{indent === 'minify' ? 'MINIFIED PREVIEW' : 'FORMATTED PREVIEW'}</span>
            {isValid && formatted && (
              <span className="font-mono text-[11px] text-emerald-400">
                {formatted.split('\n').length} lines
              </span>
            )}
          </div>
          {error ? (
            <div className="p-6 h-96 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center mb-3">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-rose-400">JSON Syntax Error</p>
              <p className="text-xs font-mono text-[var(--color-text-muted)] mt-1 max-w-md break-words">
                {error}
              </p>
            </div>
          ) : (
            <pre className="w-full h-96 p-4 overflow-auto text-sm font-mono text-n1-tools whitespace-pre">
              {formatted || <span className="text-n1-text-muted">Formatted output will appear here...</span>}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 2. Base64 Encoder / Decoder ─────────────────────────────────────────────
export function Base64Tool() {
  const isNarrowPane = Boolean(useWorkspaceInstanceMeta()?.isNarrowPane);
  const [mode, setMode] = useWorkspaceScopedState<'encode' | 'decode'>('b64_mode', 'encode');
  const [urlSafe, setUrlSafe] = useWorkspaceScopedState<boolean>('b64_urlsafe', false);
  const [input, setInput] = useWorkspaceScopedState<string>('b64_input', 'Hello, N1 Privacy Platform! 🚀');
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('base64', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  const { output, error } = useMemo(() => {
    if (!input) return { output: '', error: null };
    try {
      if (mode === 'encode') {
        const utf8Bytes = new TextEncoder().encode(input);
        let binary = '';
        for (let i = 0; i < utf8Bytes.length; i++) {
          const byte = utf8Bytes[i] ?? 0;
          binary += String.fromCharCode(byte);
        }
        let b64 = btoa(binary);
        if (urlSafe) {
          b64 = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        }
        return { output: b64, error: null };
      } else {
        let clean = input.trim();
        if (urlSafe) {
          clean = clean.replace(/-/g, '+').replace(/_/g, '/');
          while (clean.length % 4) clean += '=';
        }
        const binary = atob(clean);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return { output: new TextDecoder().decode(bytes), error: null };
      }
    } catch (err: unknown) {
      return { output: '', error: (err as Error).message };
    }
  }, [input, mode, urlSafe]);

  const handleCopy = () => {
    if (output) {
      navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)]">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode('encode')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
              mode === 'encode'
                ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
            }`}
          >
            Encode Text &rarr; Base64
          </button>
          <button
            onClick={() => setMode('decode')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
              mode === 'decode'
                ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
            }`}
          >
            Decode Base64 &rarr; Text
          </button>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={urlSafe}
              onChange={e => setUrlSafe(e.target.checked)}
              className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
            />
            <span>URL-Safe Base64</span>
          </label>
          <Button variant="primary" size="sm" onClick={handleCopy} disabled={!output}>
            {copied ? 'Copied!' : 'Copy Result'}
          </Button>
        </div>
      </div>

      {/* Editor Grid */}
      <div className={isNarrowPane ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            {mode === 'encode' ? 'INPUT PLAIN TEXT' : 'INPUT BASE64 STRING'}
          </div>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={mode === 'encode' ? 'Type or paste text to encode...' : 'Paste Base64 string to decode...'}
            className="w-full h-80 p-4 bg-transparent text-sm font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
            spellCheck={false}
          />
        </div>

        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            {mode === 'encode' ? 'BASE64 RESULT' : 'DECODED TEXT RESULT'}
          </div>
          {error ? (
            <div className="p-6 h-80 flex flex-col items-center justify-center text-center text-rose-400">
              <p className="text-sm font-semibold">Invalid Base64 Input</p>
              <p className="text-xs font-mono text-[var(--color-text-muted)] mt-1">{error}</p>
            </div>
          ) : (
            <textarea
              readOnly
              value={output}
              placeholder="Result will appear here..."
              className="w-full h-80 p-4 bg-transparent text-sm font-mono text-n1-accent-text resize-none focus:outline-none"
              spellCheck={false}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ── 3. URL Encoder / Decoder ────────────────────────────────────────────────
export function UrlEncoderTool() {
  const [input, setInput] = useWorkspaceScopedState<string>(
    'url_input',
    'https://n1.io/search?q=zero cost privacy&category=tools&sort=asc#top'
  );
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('url-encoder', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  const encoded = useMemo(() => {
    try {
      return encodeURIComponent(input);
    } catch {
      return '';
    }
  }, [input]);

  const decoded = useMemo(() => {
    try {
      return decodeURIComponent(input);
    } catch {
      return '';
    }
  }, [input]);

  const queryParams = useMemo(() => {
    try {
      const url = new URL(input);
      const params: Array<{ key: string; value: string }> = [];
      url.searchParams.forEach((value, key) => {
        params.push({ key, value });
      });
      return params;
    } catch {
      return [];
    }
  }, [input]);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Input URL / URI Component
        </label>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Paste URL or query string..."
          className="w-full h-24 p-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-sm font-mono text-[var(--color-text-primary)] focus:outline-none focus:border-n1-accent"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--color-text-secondary)]">ENCODED URI COMPONENT</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(encoded);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="p-3 rounded-lg bg-n1-surface-raised font-mono text-xs text-n1-accent-text break-all select-all max-h-36 overflow-auto">
            {encoded || '...'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-n1-text-secondary">DECODED STRING</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(decoded);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              Copy
            </Button>
          </div>
          <div className="p-3 rounded-lg bg-n1-surface-raised font-mono text-xs text-n1-tools break-all select-all max-h-36 overflow-auto">
            {decoded || '...'}
          </div>
        </div>
      </div>

      {queryParams.length > 0 && (
        <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)]">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)] mb-3">
            Parsed Query Parameters ({queryParams.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--color-border-subtle)] text-[var(--color-text-muted)]">
                  <th className="py-2 px-3">Param Key</th>
                  <th className="py-2 px-3">Decoded Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {queryParams.map((p, idx) => (
                  <tr key={idx} className="hover:bg-[var(--color-surface-raised)]/50">
                    <td className="py-2.5 px-3 font-semibold text-n1-accent-text">{p.key}</td>
                    <td className="py-2.5 px-3 text-[var(--color-text-primary)]">{p.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 4. UUID v4 Generator ────────────────────────────────────────────────────
export function UuidGeneratorTool() {
  const [count, setCount] = useWorkspaceScopedState<number>('uuid_count', 5);
  const [uppercase, setUppercase] = useWorkspaceScopedState<boolean>('uuid_upper', false);
  const [hyphens, setHyphens] = useWorkspaceScopedState<boolean>('uuid_hyphens', true);
  const [quotes, setQuotes] = useWorkspaceScopedState<boolean>('uuid_quotes', false);
  const [uuids, setUuids] = useWorkspaceScopedState<string[]>('uuid_list', []);
  const [copied, setCopied] = useState(false);

  const generateWith = React.useCallback(
    (nextCount: number, nextUpper: boolean, nextHyphens: boolean, nextQuotes: boolean) => {
      const list: string[] = [];
      for (let i = 0; i < nextCount; i++) {
        let id = crypto.randomUUID();
        if (!nextHyphens) id = id.replace(/-/g, '');
        if (nextUpper) id = id.toUpperCase();
        if (nextQuotes) id = `"${id}"`;
        list.push(id);
      }
      setUuids(list);
    },
    [setUuids]
  );

  const generate = () => {
    generateWith(count, uppercase, hyphens, quotes);
  };

  const initializedUuidRef = React.useRef(false);
  useEffect(() => {
    if (initializedUuidRef.current) return;
    initializedUuidRef.current = true;
    if (uuids.length === 0) {
      generateWith(count, uppercase, hyphens, quotes);
    }
  }, [uuids.length, count, uppercase, hyphens, quotes, generateWith]);

  const handleCopyAll = () => {
    navigator.clipboard.writeText(uuids.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Configuration Controls */}
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[var(--color-text-secondary)]">Count:</span>
            {[1, 5, 10, 25].map(n => (
              <button
                key={n}
                onClick={() => {
                  setCount(n);
                  generateWith(n, uppercase, hyphens, quotes);
                }}
                className={`px-3 py-1 text-xs rounded-lg border font-mono transition-colors ${
                  count === n
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-semibold'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-secondary)]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={uppercase}
                onChange={e => {
                  setUppercase(e.target.checked);
                  generateWith(count, e.target.checked, hyphens, quotes);
                }}
                className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
              />
              <span>Uppercase</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hyphens}
                onChange={e => {
                  setHyphens(e.target.checked);
                  generateWith(count, uppercase, e.target.checked, quotes);
                }}
                className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
              />
              <span>Hyphens</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={quotes}
                onChange={e => {
                  setQuotes(e.target.checked);
                  generateWith(count, uppercase, hyphens, e.target.checked);
                }}
                className="rounded border-[var(--color-border)] text-n1-accent focus:ring-n1-accent accent-[#ff7138]"
              />
              <span>Enclose in Quotes</span>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--color-border-subtle)]">
          <Button variant="secondary" size="sm" onClick={generate}>
            Regenerate
          </Button>
          <Button variant="primary" size="sm" onClick={handleCopyAll}>
            {copied ? 'Copied All!' : 'Copy All UUIDs'}
          </Button>
        </div>
      </div>

      {/* UUID List Display */}
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)] flex items-center justify-between">
          <span>GENERATED UUIDs ({uuids.length})</span>
          <span className="text-[11px] font-mono text-[var(--color-text-muted)]">Version 4 Cryptographic Random</span>
        </div>
        <div className="p-4 space-y-2 max-h-96 overflow-y-auto font-mono text-xs">
          {uuids.map((id, index) => (
            <div
              key={index}
              className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--color-surface-raised)] hover:border-n1-accent-border border border-transparent transition-all group"
            >
              <span className="text-n1-accent-text font-medium select-all">{id}</span>
              <button
                onClick={() => navigator.clipboard.writeText(id)}
                className="opacity-0 group-hover:opacity-100 text-[11px] text-n1-text-secondary hover:text-n1-accent-text transition-opacity px-2 py-0.5 rounded bg-n1-surface border border-n1-border-subtle"
              >
                Copy
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 5. JWT Decoder ──────────────────────────────────────────────────────────
export function JwtDecoderTool() {
  const [token, setToken] = useWorkspaceScopedState<string>(
    'jwt_token',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFsaWNlIFNtaXRoIiwiYWRtaW4iOnRydWUsImlhdCI6MTUxNjIzOTAyMiwiZXhwIjoxODMxNTQyMDIyfQ.4S15Xv9p6lY5XJ_5w6kH-8jQ0v7x5w9z3m1k2l3j4h5'
  );

  useIncomingToolHandoff('jwt-decoder', handoff => {
    if (handoff.textPayload !== undefined) {
      setToken(handoff.textPayload.trim());
    }
  });

  const { header, payload, error, isExpired, expDate } = useMemo(() => {
    if (!token.trim()) return { header: null, payload: null, error: null, isExpired: false, expDate: null };
    try {
      const parts = token.trim().split('.');
      if (parts.length < 2) throw new Error('JWT must contain at least Header and Payload parts separated by dots.');

      const decodePart = (part: string) => {
        let base64 = part.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) base64 += '=';
        const bin = atob(base64);
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
      };

      const h = decodePart(parts[0] || '');
      const p = decodePart(parts[1] || '');

      let expired = false;
      let expD = null;
      if (p.exp) {
        expD = new Date(p.exp * 1000);
        expired = expD < new Date();
      }

      return { header: h, payload: p, error: null, isExpired: expired, expDate: expD };
    } catch (err: unknown) {
      return { header: null, payload: null, error: (err as Error).message, isExpired: false, expDate: null };
    }
  }, [token]);

  return (
    <div className="space-y-6">
      <div
        role="alert"
        className="p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft text-xs font-medium text-n1-warning-text"
      >
        UNVERIFIED DECODING ONLY: Signature NOT verified. Decoded claims must never be trusted for authentication or authorization without server-side signature validation.
      </div>
      {/* Input */}
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Encoded JWT Token
        </label>
        <textarea
          value={token}
          onChange={e => setToken(e.target.value)}
          placeholder="Paste JWT string (eyJhbGciOi...)"
          className="w-full h-24 p-3 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-accent-text focus:outline-none focus:border-n1-accent break-all resize-none"
          spellCheck={false}
        />
      </div>

      {error ? (
        <div className="p-6 rounded-xl border border-n1-error-border bg-n1-error-soft text-n1-error-text text-center">
          <p className="font-semibold text-sm">Failed to decode JWT</p>
          <p className="text-xs font-mono mt-1 text-n1-text-muted">{error}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Header */}
          <div className="rounded-xl border border-n1-border-subtle bg-n1-surface overflow-hidden">
            <div className="px-4 py-2.5 bg-n1-surface-raised border-b border-n1-border-subtle flex items-center justify-between text-xs font-semibold text-n1-error-text">
              <span>HEADER: ALGORITHM & TOKEN TYPE</span>
              <span className="font-mono text-[11px] text-n1-text-muted">{header?.alg || 'None'}</span>
            </div>
            <pre className="p-4 font-mono text-xs text-n1-error-text overflow-auto max-h-80">
              {JSON.stringify(header, null, 2)}
            </pre>
          </div>

          {/* Payload */}
          <div className="rounded-xl border border-n1-border-subtle bg-n1-surface overflow-hidden">
            <div className="px-4 py-2.5 bg-n1-surface-raised border-b border-n1-border-subtle flex items-center justify-between text-xs font-semibold text-n1-accent-text">
              <span>PAYLOAD: DATA CLAIMS</span>
              {expDate && (
                <Badge variant={isExpired ? 'error' : 'success'}>
                  {isExpired ? 'Expired' : 'Active'}
                </Badge>
              )}
            </div>
            <pre className="p-4 font-mono text-xs text-n1-accent-text overflow-auto max-h-80">
              {JSON.stringify(payload, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 7. Hash Generator ───────────────────────────────────────────────────────
export function HashGeneratorTool() {
  const [input, setInput] = useWorkspaceScopedState<string>(
    'hash_input',
    'N1 Privacy First Temporary Sharing Platform'
  );
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useIncomingToolHandoff('hash-generator', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  useEffect(() => {
    async function calculateHashes() {
      if (!input) {
        setHashes({});
        return;
      }
      const enc = new TextEncoder().encode(input);
      const sha256Buf = await crypto.subtle.digest('SHA-256', enc);
      const sha512Buf = await crypto.subtle.digest('SHA-512', enc);
      const sha1Buf = await crypto.subtle.digest('SHA-1', enc);

      const bufToHex = (buf: ArrayBuffer) =>
        Array.from(new Uint8Array(buf))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');

      setHashes({
        'SHA-256': bufToHex(sha256Buf),
        'SHA-512': bufToHex(sha512Buf),
        'SHA-1': bufToHex(sha1Buf),
        'MD5': md5(input),
      });
    }
    calculateHashes();
  }, [input]);

  const copyHash = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          Input Text to Hash
        </label>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Enter text to generate hashes..."
          className="w-full h-24 p-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-sm font-mono text-[var(--color-text-primary)] focus:outline-none focus:border-n1-accent"
        />
      </div>

      <div className="space-y-3">
        {Object.entries(hashes).map(([algo, hash]) => (
          <div
            key={algo}
            className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs"
          >
            <div className="flex-1 min-w-0">
              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border mb-1.5 sm:mb-0 sm:mr-3">
                {algo}
              </span>
              <span className="text-[var(--color-text-primary)] break-all select-all">{hash}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => copyHash(algo, hash)}
              className="flex-shrink-0"
            >
              {copiedKey === algo ? 'Copied' : 'Copy'}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 8. Timestamp Converter ──────────────────────────────────────────────────
export function TimestampConverterTool() {
  const [nowSec, setNowSec] = useState<number | null>(null);
  const [timezoneLabel, setTimezoneLabel] = useState<string>('Local');
  const [epochInput, setEpochInput] = useWorkspaceScopedState<string>('ts_epoch', '');
  const [dateInput, setDateInput] = useWorkspaceScopedState<string>('ts_date', '');

  useIncomingToolHandoff('timestamp-converter', handoff => {
    if (handoff.textPayload !== undefined) {
      const val = handoff.textPayload.trim();
      if (/^-?\d{1,16}$/.test(val)) {
        setEpochInput(val);
      } else {
        const parsed = parseLocalDatetimeInput(val);
        setDateInput(parsed.ok ? formatDateToLocalDatetimeInput(parsed.date, true) : val.slice(0, 19));
      }
    }
  });

  useEffect(() => {
    const nowMs = Date.now();
    const initialSec = Math.floor(nowMs / 1000);
    const alignedDate = new Date(initialSec * 1000);
    setTimezoneLabel(getBrowserTimezoneLabel());
    setNowSec(initialSec);
    setEpochInput(prev => (prev === '' ? String(initialSec) : prev));
    setDateInput(prev => (prev === '' ? formatDateToLocalDatetimeInput(alignedDate, true) : prev));
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const parsedEpoch = useMemo(() => parseEpochTimestampInput(epochInput), [epochInput]);
  const convertedDateToEpoch = useMemo(() => parseLocalDatetimeInput(dateInput), [dateInput]);

  return (
    <div className="space-y-6">
      {/* Live Current Epoch Banner */}
      <div className="p-6 rounded-2xl border border-n1-accent-border bg-n1-accent-soft flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-n1-accent-text font-semibold block mb-1">
            Current Unix Epoch Timestamp ({timezoneLabel})
          </span>
          <div className="text-3xl sm:text-4xl font-mono font-bold text-n1-text-primary tracking-tight">
            {nowSec ?? '—'}
          </div>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            if (nowSec !== null) {
              navigator.clipboard.writeText(String(nowSec));
            }
          }}
        >
          Copy Current Epoch
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Epoch to Date */}
        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
              Epoch Timestamp &rarr; Human Date
            </h4>
            {parsedEpoch.ok && (
              <span className="text-[10px] font-mono uppercase text-n1-text-muted">
                {parsedEpoch.unit}
              </span>
            )}
          </div>
          <input
            type="text"
            aria-label="Unix epoch timestamp"
            value={epochInput}
            onChange={e => setEpochInput(e.target.value)}
            placeholder="e.g. 0 or 1704067200000"
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-accent-text focus:outline-none focus:border-n1-accent"
          />

          {parsedEpoch.ok ? (
            <div className="space-y-2 text-xs font-mono pt-2 border-t border-n1-border-subtle">
              <div>
                <span className="text-n1-text-muted block text-[10px]">UTC Time:</span>
                <span className="text-n1-text-primary">{parsedEpoch.date.toUTCString()}</span>
              </div>
              <div>
                <span className="text-n1-text-muted block text-[10px]">Local Time ({timezoneLabel}):</span>
                <span className="text-n1-tools">{parsedEpoch.date.toString()}</span>
              </div>
              <div>
                <span className="text-n1-text-muted block text-[10px]">ISO 8601 (UTC):</span>
                <span className="text-n1-accent-text">{parsedEpoch.date.toISOString()}</span>
              </div>
            </div>
          ) : (
            <p role="alert" className="text-xs text-n1-error-text">{parsedEpoch.error}</p>
          )}
        </div>

        {/* Date to Epoch */}
        <div className="p-5 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-n1-text-secondary">
              Human Date &rarr; Epoch Timestamp
            </h4>
            <span className="text-[10px] font-mono text-n1-text-muted">
              Interpreted in {timezoneLabel}
            </span>
          </div>
          <input
            type="datetime-local"
            step="1"
            aria-label={`Local date and time (${timezoneLabel})`}
            value={dateInput}
            onChange={e => setDateInput(e.target.value)}
            className="w-full p-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-sm font-mono text-n1-accent-text focus:outline-none focus:border-n1-accent"
          />

          {convertedDateToEpoch.ok ? (
            <div className="space-y-2 text-xs font-mono pt-2 border-t border-n1-border-subtle">
              <div>
                <span className="text-n1-text-muted block text-[10px]">Seconds (Unix):</span>
                <span className="text-n1-text-primary font-bold text-sm select-all">{convertedDateToEpoch.sec}</span>
              </div>
              <div>
                <span className="text-n1-text-muted block text-[10px]">Milliseconds:</span>
                <span className="text-n1-accent-text select-all">{convertedDateToEpoch.ms}</span>
              </div>
              <div>
                <span className="text-n1-text-muted block text-[10px]">ISO 8601 (UTC):</span>
                <span className="text-n1-text-secondary">{convertedDateToEpoch.date.toISOString()}</span>
              </div>
            </div>
          ) : (
            <p role="alert" className="text-xs text-n1-error-text">{convertedDateToEpoch.error}</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 9. SQL Formatter ────────────────────────────────────────────────────────
export function SqlFormatterTool() {
  const [input, setInput] = useWorkspaceScopedState<string>(
    'sql_input',
    "SELECT users.id, users.email, orders.total_amount, orders.created_at FROM users INNER JOIN orders ON users.id = orders.user_id WHERE orders.status = 'completed' AND orders.total_amount > 100 ORDER BY orders.created_at DESC LIMIT 50;"
  );
  const [copied, setCopied] = useState(false);

  useIncomingToolHandoff('sql-formatter', handoff => {
    if (handoff.textPayload !== undefined) {
      setInput(handoff.textPayload);
    }
  });

  const formatResult = useMemo(() => formatSqlSafely(input), [input]);
  const formatted = formatResult.ok ? formatResult.formatted : '';

  const handleCopy = () => {
    if (!formatResult.ok || !formatted) return;
    void navigator.clipboard.writeText(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)]">
        <span className="text-xs text-[var(--color-text-secondary)]">
          Safe SQL Tokenizer &amp; Formatter (preserves strings, quoted identifiers &amp; comments verbatim)
        </span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setInput('')} disabled={!input}>
            Clear
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleCopy}
            disabled={!formatResult.ok || !formatted}
          >
            {copied ? 'Copied!' : 'Copy Formatted SQL'}
          </Button>
        </div>
      </div>

      {!formatResult.ok && formatResult.error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text"
        >
          Unable to format safely: {formatResult.error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            INPUT RAW SQL
          </div>
          <textarea
            aria-label="Raw SQL input"
            value={input}
            onChange={e => setInput(e.target.value)}
            className="w-full h-80 p-4 bg-transparent text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
            spellCheck={false}
          />
        </div>

        <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-[var(--color-text-secondary)]">
            FORMATTED SQL
          </div>
          <pre
            aria-label="Formatted SQL output"
            className="w-full h-80 p-4 overflow-auto text-xs font-mono text-n1-accent-text whitespace-pre"
          >
            {formatResult.ok ? (formatted || '...') : '— Fix the syntax issue above to format safely —'}
          </pre>
        </div>
      </div>
    </div>
  );
}

// ── 11. HTTP Status Code Lookup ─────────────────────────────────────────────
export function HttpStatusTool() {
  const [query, setQuery] = useWorkspaceScopedState<string>('http_query', '');
  const [filterClass, setFilterClass] = useWorkspaceScopedState<string>('http_class', 'all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HTTP_STATUS_CODES.filter(c => {
      const matchQuery =
        !q ||
        String(c.code).includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.desc.toLowerCase().includes(q) ||
        c.rfc.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q);

      if (filterClass === 'all') return matchQuery;
      return matchQuery && String(c.code).startsWith(filterClass);
    });
  }, [query, filterClass]);

  return (
    <div className="space-y-6">
      {/* Search & Filter Bar */}
      <div className="p-5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
        <input
          type="search"
          aria-label="Search HTTP status codes"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search by code (e.g. 100, 206, 404) or keyword (e.g. redirect, rate limit, RFC 9110)..."
          className="w-full p-3 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-base sm:text-sm text-n1-text-primary focus:outline-none focus:border-n1-accent"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {['all', '1', '2', '3', '4', '5'].map(f => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterClass(f)}
                className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                  filterClass === f
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-semibold'
                    : 'border-n1-border-subtle text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                {f === 'all' ? `All Codes (${HTTP_STATUS_CODES.length})` : `${f}xx Codes`}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-n1-text-muted">
            Showing {filtered.length} of {HTTP_STATUS_CODES.length} (offline IANA-aligned dataset)
          </span>
        </div>
      </div>

      {/* Codes Grid or Empty State */}
      {filtered.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-n1-border bg-n1-surface text-center space-y-3">
          <p className="text-sm font-semibold text-n1-text-primary">
            No matching HTTP status codes found
          </p>
          <p className="text-xs text-n1-text-secondary">
            Try searching a different code number (100–511), keyword, or switching to All Codes.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setQuery('');
              setFilterClass('all');
            }}
          >
            Clear search &amp; filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(item => {
            const is1xx = item.code >= 100 && item.code < 200;
            const is2xx = item.code >= 200 && item.code < 300;
            const is3xx = item.code >= 300 && item.code < 400;
            const is4xx = item.code >= 400 && item.code < 500;

            const color = is1xx
              ? 'text-n1-text-primary border-n1-border'
              : is2xx
              ? 'text-n1-success-text border-n1-success-border'
              : is3xx
              ? 'text-n1-info-text border-n1-info-border'
              : is4xx
              ? 'text-n1-warning-text border-n1-warning-border'
              : 'text-n1-error-text border-n1-error-border';

            return (
              <div
                key={item.code}
                className="p-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-2 hover:border-[var(--color-border)] transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-xl font-bold font-mono shrink-0 ${color}`}>{item.code}</span>
                  <div className="text-right min-w-0">
                    <div className="text-xs font-semibold text-[var(--color-text-primary)] break-words">
                      {item.name}
                    </div>
                    <div className="text-[10px] font-mono text-n1-text-muted">{item.rfc}</div>
                  </div>
                </div>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  {item.desc}
                </p>
                {item.status !== 'standard' && (
                  <div className="pt-0.5">
                    <Badge variant={item.status === 'deprecated' ? 'error' : item.status === 'provisional' ? 'primary' : 'muted'}>
                      {item.status === 'deprecated'
                        ? 'Deprecated / Historic'
                        : item.status === 'provisional'
                        ? 'Temporary / Provisional'
                        : item.status === 'reserved'
                        ? 'Reserved / Unused'
                        : 'Unofficial'}
                    </Badge>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
