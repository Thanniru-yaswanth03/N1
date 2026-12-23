'use client';

import React, { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { searchOcrPages } from '../../lib/ocr-studio/engine';
import type { OcrPageResult } from '../../lib/ocr-studio/types';

export interface OcrInspectorPanelProps {
  sourceName: string;
  pages: OcrPageResult[];
  activePage: OcrPageResult | null;
  onSelectPageNumber: (pageNumber: number) => void;
  onEditPageText: (pageNumber: number, nextText: string) => void;
  onResetPageText: (pageNumber: number) => void;
  onCopyText: () => void;
  onSendToClipboard: () => void;
  onSendToDevStudio: () => void;
  onExportTxt: () => void;
  onExportJson: () => void;
  onExportSearchablePdf: () => void;
  isExportingPdf: boolean;
}

export function OcrInspectorPanel({
  sourceName,
  pages,
  activePage,
  onSelectPageNumber,
  onEditPageText,
  onResetPageText,
  onCopyText,
  onSendToClipboard,
  onSendToDevStudio,
  onExportTxt,
  onExportJson,
  onExportSearchablePdf,
  isExportingPdf,
}: OcrInspectorPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const searchHits = useMemo(() => searchOcrPages(pages, searchQuery), [pages, searchQuery]);
  const totalMatches = useMemo(
    () => searchHits.reduce((sum, item) => sum + item.matches, 0),
    [searchHits]
  );

  const displayedText = activePage ? activePage.editedText : '';
  const hasAnyRecognizedText = useMemo(
    () => pages.some(p => (p.editedText || '').trim().length > 0),
    [pages]
  );
  const wordCount = useMemo(
    () =>
      displayedText
        .trim()
        .split(/\s+/)
        .filter(Boolean).length,
    [displayedText]
  );

  return (
    <section
      aria-label="Recognized Text Inspector"
      className="flex flex-col rounded-2xl border border-n1-border bg-n1-surface overflow-hidden min-h-[380px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-n1-border px-3 py-2 bg-n1-surface-elevated/60">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-n1-text">
            Recognized Text
          </h2>
          {activePage && (
            <Badge variant={activePage.extractionMethod === 'ocr' ? 'success' : 'muted'}>
              {activePage.extractionMethod === 'embedded-pdf-text'
                ? 'Embedded PDF Layer'
                : activePage.confidence !== null
                  ? `${activePage.confidence}% conf`
                  : 'Local OCR'}
            </Badge>
          )}
        </div>
        {activePage && (
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-n1-text-muted">
            <span>{wordCount} words</span>
            <span>·</span>
            <span>{activePage.durationMs}ms</span>
          </div>
        )}
      </div>

      {/* Search within recognized pages */}
      <div className="border-b border-n1-border px-3 py-2 space-y-1.5 bg-n1-bg/40">
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search recognized text across pages..."
            aria-label="Search recognized text"
            className="w-full rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text placeholder:text-n1-text-muted focus:outline-none focus:ring-2 focus:ring-n1-accent"
          />
          {searchQuery.trim() && (
            <span className="shrink-0 text-[11px] font-mono text-n1-text-muted">
              {totalMatches} hit{totalMatches === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {searchQuery.trim() && searchHits.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {searchHits.map(hit => (
              <button
                key={hit.pageNumber}
                type="button"
                onClick={() => onSelectPageNumber(hit.pageNumber)}
                className="rounded-md border border-n1-border bg-n1-surface px-2 py-0.5 text-[11px] text-n1-text hover:border-n1-accent"
                title={hit.snippets[0] ?? ''}
              >
                Pg {hit.pageNumber} ({hit.matches})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Honest limitation & extraction warnings */}
      {activePage && activePage.warnings.length > 0 && (
        <div className="border-b border-n1-border bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 space-y-0.5">
          {activePage.warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
        </div>
      )}

      {/* Editable text buffer */}
      <div className="flex-1 p-3 flex flex-col gap-2">
        <textarea
          value={displayedText}
          onChange={e => {
            if (activePage) onEditPageText(activePage.pageNumber, e.target.value);
          }}
          disabled={!activePage}
          placeholder={
            pages.length === 0
              ? `Run local OCR on ${sourceName || 'your file'} to extract editable text.`
              : 'No text detected on this page. Edit manually or adjust preprocessing filters and rerun.'
          }
          aria-label="Editable OCR recognized text"
          className="flex-1 min-h-[220px] w-full resize-y rounded-xl border border-n1-border bg-n1-bg/50 p-3 font-mono text-xs leading-relaxed text-n1-text placeholder:text-n1-text-muted focus:outline-none focus:ring-2 focus:ring-n1-accent disabled:opacity-60"
        />
        {activePage && activePage.editedText !== activePage.text && (
          <div className="flex items-center justify-between text-[11px] text-n1-text-muted">
            <span>Edited locally (original raw OCR preserved for reset).</span>
            <button
              type="button"
              onClick={() => onResetPageText(activePage.pageNumber)}
              className="font-medium text-n1-accent hover:underline"
            >
              Revert to Raw OCR
            </button>
          </div>
        )}
      </div>

      {/* Export & Handoff Footer */}
      <div className="border-t border-n1-border p-3 space-y-2 bg-n1-surface-elevated/40">
        {pages.length > 0 && !hasAnyRecognizedText && (
          <p className="text-[11px] text-n1-warning-text">
            No words were recognized yet. Export and copy are disabled so you don&apos;t save an empty file or searchable PDF without text. Adjust filters and rerun, or type text manually above.
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!hasAnyRecognizedText}
            onClick={onCopyText}
          >
            Copy Text
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!hasAnyRecognizedText}
            onClick={onExportTxt}
          >
            Export .TXT
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pages.length === 0}
            onClick={onExportJson}
          >
            Export .JSON
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={!hasAnyRecognizedText || isExportingPdf}
            onClick={onExportSearchablePdf}
          >
            {isExportingPdf ? 'Building PDF...' : 'Searchable PDF'}
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-n1-border/60">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!hasAnyRecognizedText}
            onClick={onSendToClipboard}
          >
            Save to N1 Clipboard
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!hasAnyRecognizedText}
            onClick={onSendToDevStudio}
          >
            Open in Dev Studio
          </Button>
        </div>
      </div>
    </section>
  );
}
