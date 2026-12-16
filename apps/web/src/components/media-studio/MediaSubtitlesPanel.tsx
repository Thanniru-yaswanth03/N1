'use client';

import React, { useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import {
  formatVttTimestamp,
  parseSubtitles,
  serializeSrt,
  serializeVtt,
  validateSubtitleCues,
} from '../../lib/media-studio/subtitles';
import type { SubtitleCue } from '../../lib/media-studio/types';

export interface MediaSubtitlesPanelProps {
  onDownloadText: (content: string, filename: string, mime: string) => void;
  onSaveTextToClipboard: (title: string, text: string) => void;
}

const SAMPLE_SUBTITLE_SRT = `1
00:00:00,500 --> 00:00:02,800
Welcome to N1 Local Media Studio.

2
00:00:03,100 --> 00:00:06,000
Edit timestamps cleanly or convert SRT ↔ VTT locally.
`;

export function MediaSubtitlesPanel({
  onDownloadText,
  onSaveTextToClipboard,
}: MediaSubtitlesPanelProps) {
  const [rawText, setRawText] = useState<string>(SAMPLE_SUBTITLE_SRT);
  const [stem, setStem] = useState<string>('subtitles');

  const parsed = useMemo(() => parseSubtitles(rawText), [rawText]);
  const cueIssues = useMemo(() => validateSubtitleCues(parsed.cues), [parsed.cues]);

  const updateCueText = (idx: number, nextText: string) => {
    const updated: SubtitleCue[] = parsed.cues.map((c, i) =>
      i === idx ? { ...c, text: nextText } : c
    );
    setRawText(parsed.format === 'vtt' ? serializeVtt(updated) : serializeSrt(updated));
  };

  const addCue = () => {
    const lastEnd = parsed.cues[parsed.cues.length - 1]?.endMs ?? 0;
    const next: SubtitleCue[] = [
      ...parsed.cues,
      {
        index: parsed.cues.length + 1,
        startMs: lastEnd + 250,
        endMs: lastEnd + 2500,
        text: 'New subtitle line',
      },
    ];
    setRawText(parsed.format === 'vtt' ? serializeVtt(next) : serializeSrt(next));
  };

  return (
    <section
      aria-label="SRT and VTT Subtitle Editor"
      className="rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-n1-text">Subtitles Editor &amp; Converter</h2>
          <Badge variant="muted">
            {parsed.format.toUpperCase()} · {parsed.cues.length} cues
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <input
            type="file"
            accept=".srt,.vtt,text/vtt,text/plain"
            aria-label="Import subtitle file"
            className="hidden"
            id="media-subtitle-upload"
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setStem(f.name.replace(/\.[^.]+$/, '') || 'subtitles');
              setRawText(await f.text());
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => document.getElementById('media-subtitle-upload')?.click()}
          >
            + Import .SRT / .VTT
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={addCue}>
            + Add Cue
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={parsed.cues.length === 0}
            onClick={() => onDownloadText(serializeSrt(parsed.cues), `${stem}.srt`, 'application/x-subrip')}
          >
            Export .SRT
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={parsed.cues.length === 0}
            onClick={() => onDownloadText(serializeVtt(parsed.cues), `${stem}.vtt`, 'text/vtt')}
          >
            Export .VTT
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={parsed.cues.length === 0}
            onClick={() => onSaveTextToClipboard(`${stem}.vtt`, serializeVtt(parsed.cues))}
          >
            Clipboard
          </Button>
        </div>
      </div>

      {(parsed.warnings.length > 0 || cueIssues.length > 0) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
          {[...parsed.warnings, ...cueIssues].slice(0, 5).map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-n1-text-muted block">
            Raw SRT / WebVTT Source
          </label>
          <textarea
            value={rawText}
            onChange={e => setRawText(e.target.value)}
            aria-label="Raw subtitle source"
            className="w-full min-h-[260px] rounded-xl border border-n1-border bg-n1-bg/50 p-3 font-mono text-xs text-n1-text focus:outline-none focus:ring-2 focus:ring-n1-accent"
          />
        </div>

        <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
          <span className="text-xs font-medium text-n1-text-muted block">
            Parsed Cue Timeline ({parsed.cues.length})
          </span>
          {parsed.cues.map((cue, idx) => (
            <div
              key={`${idx}-${cue.startMs}`}
              className="rounded-xl border border-n1-border bg-n1-bg/40 p-2.5 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between font-mono text-[11px] text-n1-text-muted">
                <span>Cue #{idx + 1}</span>
                <span>
                  {formatVttTimestamp(cue.startMs)} → {formatVttTimestamp(cue.endMs)}
                </span>
              </div>
              <input
                type="text"
                value={cue.text}
                onChange={e => updateCueText(idx, e.target.value)}
                aria-label={`Subtitle cue ${idx + 1} text`}
                className="w-full rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
