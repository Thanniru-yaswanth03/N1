'use client';

import React, { useMemo } from 'react';
import { renderSafeMarkdown } from '../../../lib/markdown-safe';
import {
  useWorkspaceInstanceMeta,
  useWorkspaceScopedState,
} from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';

export function MarkdownFormatterTool() {
  const workspaceMeta = useWorkspaceInstanceMeta();
  const isNarrowPane = Boolean(workspaceMeta?.isNarrowPane);
  const [md, setMd] = useWorkspaceScopedState(
    'markdown_src',
    '# N1 Privacy Platform\n\n> Free, privacy-first browser utilities and temporary sharing.\n\n## Core Features\n\n- **File Studio AES-256-GCM Encryption** (browser-local)\n- *Temporary Server-Mediated Drops*\n- Reusable ToolCard & ToolLayout components\n\n```json\n{\n  "status": "ready",\n  "tools": 32\n}\n```\n'
  );

  useIncomingToolHandoff('markdown-formatter', handoff => {
    if (handoff.textPayload !== undefined) {
      setMd(handoff.textPayload);
    }
  });

  const safeHtml = useMemo(() => renderSafeMarkdown(md), [md]);

  return (
    <div className={isNarrowPane ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
      <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] flex items-center justify-between text-xs font-semibold text-[var(--color-text-secondary)]">
          <span>MARKDOWN SOURCE</span>
          <button
            type="button"
            onClick={() =>
              clipboardStore.addTextItem({
                text: md,
                type: 'text',
                title: 'Markdown Document',
                source: 'tool-output',
                sourceLabel: 'Markdown Formatter',
              })
            }
            className="text-[11px] font-mono text-n1-accent-text hover:underline cursor-pointer"
          >
            + Shelf
          </button>
        </div>
        <textarea
          value={md}
          onChange={e => setMd(e.target.value)}
          aria-label="Markdown source input"
          className="w-full h-96 p-4 bg-transparent text-base sm:text-xs font-mono text-[var(--color-text-primary)] resize-none focus:outline-none"
        />
      </div>

      <div className="flex flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--color-surface-raised)] border-b border-[var(--color-border-subtle)] text-xs font-semibold text-n1-accent-text">
          SANITIZED HTML PREVIEW
        </div>
        <div className="w-full h-96 p-6 overflow-auto text-sm text-n1-text-primary space-y-3 prose dark:prose-invert max-w-none [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-n1-accent-text [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-medium [&_blockquote]:border-l-4 [&_blockquote]:border-n1-accent [&_blockquote]:pl-3 [&_blockquote]:italic [&_pre]:p-3 [&_pre]:rounded-lg [&_pre]:bg-n1-surface-raised [&_pre]:font-mono [&_pre]:text-xs [&_pre]:overflow-auto [&_ul]:list-disc [&_ul]:ml-5 [&_ol]:list-decimal [&_ol]:ml-5 [&_a]:text-n1-board [&_a]:underline">
          <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
        </div>
      </div>
    </div>
  );
}
