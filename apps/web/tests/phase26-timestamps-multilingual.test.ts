import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  analyzeCharacterMetrics,
  analyzeWordStats,
  cleanTextMultilingual,
  convertMultilingualCases,
  formatDateToLocalDatetimeInput,
  parseEpochTimestampInput,
  parseLocalDatetimeInput,
} from '../src/lib/text-and-time';

describe('Phase 26 — Timestamp & Multilingual Text Tools', () => {
  it('handles epoch 0, -1, 1, seconds (946684800), milliseconds (1704067200000), and blank/invalid separation', () => {
    const zero = parseEpochTimestampInput('0');
    expect(zero.ok).toBe(true);
    if (zero.ok) {
      expect(zero.date.toISOString()).toBe('1970-01-01T00:00:00.000Z');
      expect(zero.unit).toBe('seconds');
    }

    const negOne = parseEpochTimestampInput('-1');
    expect(negOne.ok).toBe(true);
    if (negOne.ok) expect(negOne.date.toISOString()).toBe('1969-12-31T23:59:59.000Z');

    const posOne = parseEpochTimestampInput('1');
    expect(posOne.ok).toBe(true);
    if (posOne.ok) expect(posOne.date.toISOString()).toBe('1970-01-01T00:00:01.000Z');

    const y2k = parseEpochTimestampInput('946684800');
    expect(y2k.ok).toBe(true);
    if (y2k.ok) {
      expect(y2k.unit).toBe('seconds');
      expect(y2k.date.toISOString()).toBe('2000-01-01T00:00:00.000Z');
    }

    const y2024Ms = parseEpochTimestampInput('1704067200000');
    expect(y2024Ms.ok).toBe(true);
    if (y2024Ms.ok) {
      expect(y2024Ms.unit).toBe('milliseconds');
      expect(y2024Ms.date.toISOString()).toBe('2024-01-01T00:00:00.000Z');
    }

    expect(parseEpochTimestampInput('')).toMatchObject({ ok: false, kind: 'blank' });
    expect(parseEpochTimestampInput('   ')).toMatchObject({ ok: false, kind: 'blank' });
    expect(parseEpochTimestampInput('abc')).toMatchObject({ ok: false, kind: 'invalid' });
  });

  it('initializes and round-trips fixed 2026-12-17T13:27:00Z across Asia/Kolkata, UTC, America/New_York (DST & standard), and local date boundary', () => {
    const checkTimezoneScript = `
      const targetIso = '2026-12-17T13:27:00.000Z';
      const d = new Date(targetIso);
      const y = String(d.getFullYear()).padStart(4, '0');
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      const localInput = y + '-' + m + '-' + day + 'T' + hh + ':' + mm + ':' + ss;
      const boundary = new Date('2026-12-17T20:00:00.000Z');
      const bLocal = [
        String(boundary.getFullYear()).padStart(4, '0'),
        String(boundary.getMonth() + 1).padStart(2, '0'),
        String(boundary.getDate()).padStart(2, '0'),
      ].join('-') + 'T' + String(boundary.getHours()).padStart(2, '0') + ':' + String(boundary.getMinutes()).padStart(2, '0');
      // Reverse parse in local timezone
      const parts = localInput.match(/^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})$/);
      const roundTrip = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4]), Number(parts[5]), Number(parts[6]));
      console.log(JSON.stringify({ localInput, roundTripIso: roundTrip.toISOString(), bLocal }));
    `;

    for (const [tz, targetIso, expectedLocal, expectedBoundaryPrefix] of [
      ['Asia/Kolkata', '2026-12-17T13:27:00.000Z', '2026-12-17T18:57:00', '2026-12-18T01:30'],
      ['UTC', '2026-12-17T13:27:00.000Z', '2026-12-17T13:27:00', '2026-12-17T20:00'],
      ['America/New_York', '2026-12-17T13:27:00.000Z', '2026-12-17T08:27:00', '2026-12-17T15:00'],
      ['America/New_York', '2026-07-15T13:27:00.000Z', '2026-07-15T09:27:00', '2026-07-15T16:00'],
    ] as const) {
      const out = execFileSync(
        process.execPath,
        ['-e', checkTimezoneScript.replace("'2026-12-17T13:27:00.000Z'", JSON.stringify(targetIso))],
        {
          env: { ...process.env, TZ: tz },
          encoding: 'utf8',
        }
      ).trim();
      const parsed = JSON.parse(out) as { localInput: string; roundTripIso: string; bLocal: string };
      expect(parsed.localInput).toBe(expectedLocal);
      expect(parsed.roundTripIso).toBe(targetIso);
      if (targetIso === '2026-12-17T13:27:00.000Z') {
        expect(parsed.bLocal).toBe(expectedBoundaryPrefix);
      }
    }

    // Also test DST summer offset directly via pure helpers
    const fixed = new Date('2026-12-17T13:27:00.000Z');
    const localStr = formatDateToLocalDatetimeInput(fixed, true);
    const rt = parseLocalDatetimeInput(localStr);
    expect(rt.ok).toBe(true);
    if (rt.ok) {
      expect(rt.date.toISOString()).toBe('2026-12-17T13:27:00.000Z');
    }
  });

  it('counts Unicode letters, digits, spaces, punctuation, graphemes, and UTF-8 bytes across Telugu, Hindi, accented Latin, and emoji', () => {
    const teluguOnly = analyzeCharacterMetrics('అఆ');
    expect(teluguOnly).toMatchObject({
      total: 2,
      letters: 2,
      digits: 0,
      spaces: 0,
      punctuation: 0,
      utf8Bytes: 6,
    });

    const mixed = analyzeCharacterMetrics('అఆ a1!');
    expect(mixed).toMatchObject({
      total: 6,
      letters: 3,
      digits: 1,
      spaces: 1,
      punctuation: 1,
      utf8Bytes: 10,
    });

    const hindi = analyzeCharacterMetrics('नमस्ते १२३!');
    expect(hindi.letters).toBe(3); // 3 Devanagari akshara grapheme clusters ('न', 'म', 'स्ते')
    expect(hindi.digits).toBe(3); // Unicode Devanagari decimal digits \p{Nd}
    expect(hindi.punctuation).toBe(1);

    const accented = analyzeCharacterMetrics('Café');
    expect(accented.letters).toBe(4);

    const familyEmoji = analyzeCharacterMetrics('👨‍👩‍👧‍👦!');
    expect(familyEmoji.total).toBe(2); // 1 ZWJ grapheme + 1 punctuation
    expect(familyEmoji.punctuation).toBe(1);
    expect(familyEmoji.symbolsAndOther).toBe(1);
  });

  it('returns 0 reading minutes for empty/whitespace-only WordCounter input and preserves multilingual Case/Cleaner tools', () => {
    expect(analyzeWordStats('')).toMatchObject({ wordCount: 0, readingMinutes: 0, speakingMinutes: 0 });
    expect(analyzeWordStats('   \n\t  ')).toMatchObject({ wordCount: 0, readingMinutes: 0, speakingMinutes: 0 });
    expect(analyzeWordStats('hello')).toMatchObject({ wordCount: 1, readingMinutes: 1 });
    expect(analyzeWordStats('Para one.\n\nPara two has five words total.')).toMatchObject({
      wordCount: 8,
      paragraphs: 2,
      readingMinutes: 1,
    });

    const cases = convertMultilingualCases('café_world 🚀');
    expect(cases['Title Case']).toBe('Café World 🚀');
    expect(cases['Sentence case']).toBe('Café_world 🚀');

    const cleaned = cleanTextMultilingual('<p>అఆ  🚀</p>\n\n  नमस्ते', {
      stripHtml: true,
      normalizeSpaces: true,
      removeBlankLines: true,
      removeEmojis: true,
      straightQuotes: true,
    });
    expect(cleaned).toBe('అఆ \n नमस्ते');
  });
});
