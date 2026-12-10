'use client';

import React, { useState } from 'react';
import { cn } from '../../lib/utils';

export interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  className?: string;
}

export function CodeBlock({
  code,
  language = 'text',
  filename,
  showLineNumbers = false,
  className,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is restricted
    }
  };

  const lines = code.trim().split('\n');

  return (
    <div
      className={cn(
        'rounded-xl border border-n1-border bg-n1-editor-bg overflow-hidden text-left font-mono text-xs shadow-sm',
        className
      )}
    >
      <div className="flex items-center justify-between px-4 py-2 bg-n1-surface-raised border-b border-n1-border-subtle select-none">
        <div className="flex items-center gap-2 text-n1-text-secondary">
          <div className="flex items-center gap-1.5 mr-1" aria-hidden="true">
            <span className="w-2 h-2 rounded-full bg-n1-border-strong" />
            <span className="w-2 h-2 rounded-full bg-n1-border-strong" />
            <span className="w-2 h-2 rounded-full bg-n1-border-strong" />
          </div>

          {filename ? (
            <span className="font-semibold text-n1-text-primary text-[11px]">{filename}</span>
          ) : (
            <span className="type-meta text-[10px] text-n1-text-muted">{language}</span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code to clipboard"
          className={cn(
            'flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors focus-ring cursor-pointer',
            copied
              ? 'bg-n1-success-soft text-n1-success-text border border-n1-success-border'
              : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-overlay'
          )}
        >
          {copied ? (
            <>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span>Copied</span>
            </>
          ) : (
            <>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                />
              </svg>
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <div className="p-4 overflow-x-auto text-n1-text-primary leading-relaxed">
        {showLineNumbers ? (
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-n1-surface-raised/50">
                  <td className="pr-4 text-right text-n1-text-muted select-none w-8 text-[11px] type-stat">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <pre className="whitespace-pre-wrap">{code}</pre>
        )}
      </div>
    </div>
  );
}
