import type { SubtitleCue } from './types';

export function parseSubtitleTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  // HH:MM:SS.mmm or MM:SS.mmm
  const fullMatch = clean.match(/^(\d{1,3}):(\d{2}):(\d{2})\.(\d{1,3})$/);
  if (fullMatch) {
    const h = Number(fullMatch[1]);
    const m = Number(fullMatch[2]);
    const s = Number(fullMatch[3]);
    const ms = Number(fullMatch[4]!.padEnd(3, '0'));
    if (m > 59 || s > 59) return null;
    return ((h * 3600 + m * 60 + s) * 1000) + ms;
  }
  const shortMatch = clean.match(/^(\d{1,2}):(\d{2})\.(\d{1,3})$/);
  if (shortMatch) {
    const m = Number(shortMatch[1]);
    const s = Number(shortMatch[2]);
    const ms = Number(shortMatch[3]!.padEnd(3, '0'));
    if (m > 59 || s > 59) return null;
    return ((m * 60 + s) * 1000) + ms;
  }
  return null;
}

export function formatSrtTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const remH = clamped % 3_600_000;
  const mins = Math.floor(remH / 60_000);
  const remM = remH % 60_000;
  const secs = Math.floor(remM / 1000);
  const millis = remM % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(
    2,
    '0'
  )},${String(millis).padStart(3, '0')}`;
}

export function formatVttTimestamp(ms: number): string {
  return formatSrtTimestamp(ms).replace(',', '.');
}

export function parseSubtitles(raw: string): {
  format: 'srt' | 'vtt' | 'unknown';
  cues: SubtitleCue[];
  warnings: string[];
} {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { format: 'unknown', cues: [], warnings: ['Empty subtitle input.'] };
  }

  const isVtt = /^WEBVTT(?:\s|$)/i.test(normalized);
  const blocks = normalized
    .replace(/^WEBVTT[^\n]*\n?/i, '')
    .split(/\n{2,}/)
    .map(b => b.trim())
    .filter(Boolean);

  const cues: SubtitleCue[] = [];
  const warnings: string[] = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    // Skip NOTE or STYLE blocks in VTT cleanly
    if (/^(NOTE|STYLE|REGION)\b/i.test(lines[0] ?? '')) continue;

    let timeLineIdx = 0;
    if (lines.length >= 2 && !lines[0]!.includes('-->') && lines[1]!.includes('-->')) {
      timeLineIdx = 1;
    }

    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes('-->')) {
      warnings.push(`Skipped block without timing arrow: "${(lines[0] ?? '').slice(0, 40)}"`);
      continue;
    }

    const [leftRaw, rightAndSettings] = timeLine.split('-->');
    if (!leftRaw || !rightAndSettings) continue;
    const rightRaw = rightAndSettings.trim().split(/\s+/)[0] ?? '';

    const startMs = parseSubtitleTimestamp(leftRaw);
    const endMs = parseSubtitleTimestamp(rightRaw);
    if (startMs === null || endMs === null) {
      warnings.push(`Invalid timestamp format: "${timeLine.trim()}"`);
      continue;
    }

    const textLines = lines.slice(timeLineIdx + 1).join('\n').trim();
    cues.push({
      index: cues.length + 1,
      startMs,
      endMs,
      text: textLines,
    });
  }

  const detectedFormat = cues.length === 0 ? 'unknown' : isVtt ? 'vtt' : 'srt';
  return {
    format: detectedFormat,
    cues,
    warnings,
  };
}

export function validateSubtitleCues(cues: SubtitleCue[]): string[] {
  const issues: string[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cur = cues[i]!;
    if (cur.endMs <= cur.startMs) {
      issues.push(`Cue #${i + 1}: end timestamp must be strictly after start timestamp.`);
    }
    if (i > 0 && cur.startMs < cues[i - 1]!.endMs) {
      issues.push(`Cue #${i + 1}: starts before previous cue #${i} ends.`);
    }
  }
  return issues;
}

export function serializeSrt(cues: SubtitleCue[]): string {
  return (
    cues
      .map(
        (cue, idx) =>
          `${idx + 1}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${cue.text.trim()}`
      )
      .join('\n\n') + (cues.length > 0 ? '\n' : '')
  );
}

export function serializeVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${cue.text.trim()}`
    )
    .join('\n\n');
  return `WEBVTT\n\n${body}${cues.length > 0 ? '\n' : ''}`;
}
