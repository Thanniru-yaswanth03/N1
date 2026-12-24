export type ParsedEpochResult =
  | { ok: true; date: Date; unit: 'seconds' | 'milliseconds'; epochSeconds: number; epochMs: number }
  | { ok: false; kind: 'blank' | 'invalid'; error: string };

export function parseEpochTimestampInput(rawInput: string): ParsedEpochResult {
  const raw = rawInput.trim();
  if (!raw) {
    return { ok: false, kind: 'blank', error: 'Enter a Unix timestamp in seconds or milliseconds.' };
  }
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    return { ok: false, kind: 'invalid', error: 'Invalid timestamp format. Enter numeric seconds or milliseconds.' };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { ok: false, kind: 'invalid', error: 'Timestamp exceeds finite numeric bounds.' };
  }

  // Values with |n| >= 1e11 (~year 1973+ in ms or >=100B) are treated as milliseconds; smaller |n| (including 0, -1, 1, 946684800) are seconds
  const isMs = Math.abs(num) >= 1e11;
  const ms = Math.trunc(isMs ? num : num * 1000);
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, kind: 'invalid', error: 'Timestamp falls outside valid JavaScript Date range.' };
  }

  return {
    ok: true,
    date,
    unit: isMs ? 'milliseconds' : 'seconds',
    epochSeconds: Math.floor(ms / 1000),
    epochMs: ms,
  };
}

/**
 * Formats a Date into an HTML `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm:ss`)
 * using LOCAL wall-clock calendar and clock fields rather than UTC `toISOString()`.
 */
export function formatDateToLocalDatetimeInput(date: Date, includeSeconds = true): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (!includeSeconds) return `${y}-${m}-${d}T${hh}:${mm}`;
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

export type ParsedLocalDateResult =
  | { ok: true; date: Date; sec: number; ms: number }
  | { ok: false; kind: 'blank' | 'invalid'; error: string };

/**
 * Parses an HTML `datetime-local` string (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`)
 * strictly in the browser's LOCAL timezone.
 */
export function parseLocalDatetimeInput(rawInput: string): ParsedLocalDateResult {
  const raw = rawInput.trim();
  if (!raw) {
    return { ok: false, kind: 'blank', error: 'Select a local date and time.' };
  }

  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    const second = m[6] ? Number(m[6]) : 0;

    const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
    if (
      !Number.isNaN(localDate.getTime()) &&
      localDate.getFullYear() === year &&
      localDate.getMonth() === month - 1 &&
      localDate.getDate() === day
    ) {
      const ms = localDate.getTime();
      return { ok: true, date: localDate, sec: Math.floor(ms / 1000), ms };
    }
    return { ok: false, kind: 'invalid', error: 'Invalid calendar date or time.' };
  }

  // Fallback for full ISO strings containing explicit Z / offset
  const fallback = new Date(raw);
  if (Number.isNaN(fallback.getTime())) {
    return { ok: false, kind: 'invalid', error: 'Invalid date/time format.' };
  }
  const ms = fallback.getTime();
  return { ok: true, date: fallback, sec: Math.floor(ms / 1000), ms };
}

export function getBrowserTimezoneLabel(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    return 'Local';
  }
}

/**
 * Splits a string into user-perceived grapheme clusters using `Intl.Segmenter`
 * with a surrogate-safe `[...text]` code-point fallback.
 */
export function segmentGraphemes(text: string): string[] {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const out: string[] = [];
    for (const seg of segmenter.segment(text)) {
      out.push(seg.segment);
    }
    return out;
  }
  return Array.from(text);
}

export interface WordStats {
  wordCount: number;
  charsWithSpaces: number;
  charsWithoutSpaces: number;
  sentences: number;
  paragraphs: number;
  readingMinutes: number;
  speakingMinutes: number;
}

export function analyzeWordStats(text: string): WordStats {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  const charsWithSpaces = segmentGraphemes(text).length;
  const charsWithoutSpaces = segmentGraphemes(text.replace(/\s+/g, '')).length;
  const sentences = trimmed ? (trimmed.match(/[^.!?]+[.!?]+(\s|$)/g) || [trimmed]).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\r?\n+/).filter(l => l.trim().length > 0).length : 0;

  return {
    wordCount: words.length,
    charsWithSpaces,
    charsWithoutSpaces,
    sentences,
    paragraphs,
    readingMinutes: words.length === 0 ? 0 : Math.max(1, Math.ceil(words.length / 200)),
    speakingMinutes: words.length === 0 ? 0 : Math.max(1, Math.ceil(words.length / 130)),
  };
}

export interface CharacterMetrics {
  total: number;
  codeUnits: number;
  letters: number;
  digits: number;
  spaces: number;
  punctuation: number;
  symbolsAndOther: number;
  utf8Bytes: number;
}

export function analyzeCharacterMetrics(text: string): CharacterMetrics {
  const graphemes = segmentGraphemes(text);
  let letters = 0;
  let digits = 0;
  let spaces = 0;
  let punctuation = 0;
  let symbolsAndOther = 0;

  for (const g of graphemes) {
    if (/^\s+$/u.test(g)) {
      spaces += 1;
    } else if (/\p{Nd}/u.test(g)) {
      digits += 1;
    } else if (/\p{L}/u.test(g)) {
      letters += 1;
    } else if (/\p{P}/u.test(g)) {
      punctuation += 1;
    } else {
      symbolsAndOther += 1;
    }
  }

  return {
    total: graphemes.length,
    codeUnits: text.length,
    letters,
    digits,
    spaces,
    punctuation,
    symbolsAndOther,
    utf8Bytes: new TextEncoder().encode(text).length,
  };
}

function capitalizeFirstGrapheme(word: string): string {
  const parts = segmentGraphemes(word);
  if (parts.length === 0) return '';
  return parts[0]!.toLocaleUpperCase() + parts.slice(1).join('').toLocaleLowerCase();
}

export function convertMultilingualCases(text: string): Record<string, string> {
  const raw = text.trim();
  if (!raw) return {};

  const words = raw.split(/[\s_-]+/).filter(Boolean);
  const upper = raw.toLocaleUpperCase();
  const lower = raw.toLocaleLowerCase();
  const title = words.map(capitalizeFirstGrapheme).join(' ');
  const sentence = lower.replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, match => match.toLocaleUpperCase());
  const camel = words
    .map((w, i) => (i === 0 ? w.toLocaleLowerCase() : capitalizeFirstGrapheme(w)))
    .join('');
  const pascal = words.map(capitalizeFirstGrapheme).join('');
  const snake = words.map(w => w.toLocaleLowerCase()).join('_');
  const constant = words.map(w => w.toLocaleUpperCase()).join('_');
  const kebab = words.map(w => w.toLocaleLowerCase()).join('-');
  const dot = words.map(w => w.toLocaleLowerCase()).join('.');

  return {
    UPPERCASE: upper,
    lowercase: lower,
    'Title Case': title,
    'Sentence case': sentence,
    camelCase: camel,
    PascalCase: pascal,
    snake_case: snake,
    CONSTANT_CASE: constant,
    'kebab-case': kebab,
    'dot.case': dot,
  };
}

const HTML_BLOCK_BREAK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'nav',
  'aside',
  'main',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'ul',
  'ol',
  'dl',
  'dt',
  'dd',
  'tr',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'blockquote',
  'pre',
  'hr',
  'figure',
  'figcaption',
  'address',
  'fieldset',
  'form',
]);

const HTML_NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
};

function decodeHtmlEntitiesOnce(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in HTML_NAMED_ENTITIES) return HTML_NAMED_ENTITIES[lower]!;
    if (lower.startsWith('#x')) {
      const cp = parseInt(lower.slice(2), 16);
      if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return full;
        }
      }
      return full;
    }
    if (lower.startsWith('#')) {
      const cp = parseInt(lower.slice(1), 10);
      if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return full;
        }
      }
      return full;
    }
    return full;
  });
}

function stripHtmlPreservingBoundaries(input: string): string {
  // Remove comments & non-visible executable/style blocks without parsing via innerHTML
  let s = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '\n');

  // Replace tags while preserving structural line/cell separators
  s = s.replace(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)\s*>/g, (_m, _close: string, rawTag: string) => {
    const tag = rawTag.toLowerCase();
    if (tag === 'br') return '\n';
    if (tag === 'td' || tag === 'th') return ' ';
    if (HTML_BLOCK_BREAK_TAGS.has(tag)) return '\n';
    return '';
  });

  // Decode standard HTML entities in a single non-recursive pass
  s = decodeHtmlEntitiesOnce(s);

  // Clean line boundaries introduced by adjacent open/close block tags:
  // e.g. "<p>One</p><p>Two</p>" -> "One\n\nTwo" (or "One\nTwo" if removeBlankLines is enabled)
  s = s.replace(/\r\n?/g, '\n');
  s = s
    .split('\n')
    .map(line => line.replace(/^[ \t]+|[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
  return s;
}

export function cleanTextMultilingual(
  text: string,
  options: {
    stripHtml: boolean;
    normalizeSpaces: boolean;
    removeBlankLines: boolean;
    removeEmojis: boolean;
    straightQuotes: boolean;
  }
): string {
  let res = text.replace(/\r\n?/g, '\n');
  if (options.stripHtml) {
    res = stripHtmlPreservingBoundaries(res);
  }
  if (options.straightQuotes) {
    res = res.replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'");
  }
  if (options.removeEmojis) {
    res = res.replace(/(?:\p{Extended_Pictographic}(?:\u200D\p{Extended_Pictographic})*|\uFE0F)/gu, '');
  }
  if (options.normalizeSpaces) {
    res = res
      .split('\n')
      .map(line => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n');
  }
  if (options.removeBlankLines) {
    res = res
      .split('\n')
      .filter(l => l.trim().length > 0)
      .join('\n');
  }
  return res;
}
