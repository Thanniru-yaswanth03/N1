import { diffLines, type Change } from 'diff';
import {
  DEV_STUDIO_LIMITS,
  type EnvDiffRow,
  type JwtInspectionResult,
  type ParsedLogRecord,
} from './types';

function decodeBase64UrlToUtf8(part: string): string {
  let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Decodes JWT header & claims purely for local inspection.
 * NEVER verifies cryptographic signatures or validates trust.
 */
export function inspectJwtToken(rawToken: string): JwtInspectionResult {
  const token = rawToken.trim();
  const baseWarning =
    'UNVERIFIED DECODING ONLY: Signature NOT verified. Never treat decoded claims as authenticated proof.';

  if (!token) {
    return {
      validFormat: false,
      header: null,
      payload: null,
      signatureSegmentPresent: false,
      signatureVerified: false,
      securityNotice: baseWarning,
      algorithm: 'None',
      issuedAtIso: null,
      expiresAtIso: null,
      isExpired: null,
      error: 'Enter a JWT string to inspect.',
    };
  }

  const parts = token.split('.');
  if (parts.length < 2 || parts.length > 3) {
    return {
      validFormat: false,
      header: null,
      payload: null,
      signatureSegmentPresent: false,
      signatureVerified: false,
      securityNotice: baseWarning,
      algorithm: 'Invalid',
      issuedAtIso: null,
      expiresAtIso: null,
      isExpired: null,
      error: 'JWT must have 2 or 3 dot-separated Base64URL segments (header.payload[.signature]).',
    };
  }

  try {
    const header = JSON.parse(decodeBase64UrlToUtf8(parts[0] || '')) as Record<string, unknown>;
    const payload = JSON.parse(decodeBase64UrlToUtf8(parts[1] || '')) as Record<string, unknown>;
    const alg = typeof header?.alg === 'string' ? header.alg : 'Unknown';
    const iatNum = typeof payload?.iat === 'number' ? payload.iat : null;
    const expNum = typeof payload?.exp === 'number' ? payload.exp : null;
    const issuedAtIso = iatNum !== null ? new Date(iatNum * 1000).toISOString() : null;
    const expiresAtIso = expNum !== null ? new Date(expNum * 1000).toISOString() : null;
    const isExpired = expNum !== null ? expNum * 1000 < Date.now() : null;

    return {
      validFormat: true,
      header,
      payload,
      signatureSegmentPresent: Boolean(parts[2] && parts[2].trim().length > 0),
      signatureVerified: false,
      securityNotice:
        alg.toLowerCase() === 'none'
          ? `${baseWarning} Header uses alg="none".`
          : baseWarning,
      algorithm: alg,
      issuedAtIso,
      expiresAtIso,
      isExpired,
    };
  } catch (err) {
    return {
      validFormat: false,
      header: null,
      payload: null,
      signatureSegmentPresent: Boolean(parts[2]),
      signatureVerified: false,
      securityNotice: baseWarning,
      algorithm: 'Error',
      issuedAtIso: null,
      expiresAtIso: null,
      isExpired: null,
      error: err instanceof Error ? err.message : 'Failed to parse Base64URL JSON segments.',
    };
  }
}

export interface PasswordGenOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous?: boolean;
}

export function generateCryptoPassword(opts: PasswordGenOptions): {
  password: string;
  entropyBits: number;
} {
  let upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let lower = 'abcdefghijklmnopqrstuvwxyz';
  let digits = '0123456789';
  const sym = '!@#$%^&*()-_=+[]{}|;:,.<>?';

  if (opts.excludeAmbiguous) {
    upper = upper.replace(/[IO]/g, '');
    lower = lower.replace(/[lo]/g, '');
    digits = digits.replace(/[01]/g, '');
  }

  let alphabet = '';
  const requiredPools: string[] = [];
  if (opts.uppercase) {
    alphabet += upper;
    requiredPools.push(upper);
  }
  if (opts.lowercase) {
    alphabet += lower;
    requiredPools.push(lower);
  }
  if (opts.numbers) {
    alphabet += digits;
    requiredPools.push(digits);
  }
  if (opts.symbols) {
    alphabet += sym;
    requiredPools.push(sym);
  }
  if (!alphabet) {
    throw new Error('Enable at least one character set.');
  }

  const length = Math.max(8, Math.min(opts.length, 128));
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Web Crypto API (crypto.getRandomValues) is required.');
  }

  const unbiasedPick = (pool: string): string => {
    const maxValid = Math.floor(0x100000000 / pool.length) * pool.length;
    const buf = new Uint32Array(1);
    let val = maxValid;
    do {
      cryptoApi.getRandomValues(buf);
      val = buf[0]!;
    } while (val >= maxValid);
    return pool[val % pool.length]!;
  };

  const chars: string[] = [];
  for (const pool of requiredPools) {
    if (chars.length < length) chars.push(unbiasedPick(pool));
  }
  while (chars.length < length) {
    chars.push(unbiasedPick(alphabet));
  }

  // Fisher-Yates unbiased shuffle
  const rbuf = new Uint32Array(1);
  for (let i = chars.length - 1; i > 0; i--) {
    const span = i + 1;
    const maxValid = Math.floor(0x100000000 / span) * span;
    let v = maxValid;
    do {
      cryptoApi.getRandomValues(rbuf);
      v = rbuf[0]!;
    } while (v >= maxValid);
    const j = v % span;
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  const entropyBits = Math.round(length * Math.log2(alphabet.length) * 10) / 10;
  return { password: chars.join(''), entropyBits };
}

export type TextEncodingMode =
  | 'base64-encode'
  | 'base64-decode'
  | 'url-encode'
  | 'url-decode'
  | 'utf8-hex-encode'
  | 'utf8-hex-decode'
  | 'unicode-escape'
  | 'unicode-unescape';

export function transformEncodedText(input: string, mode: TextEncodingMode): string {
  switch (mode) {
    case 'base64-encode': {
      const bytes = new TextEncoder().encode(input);
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }
    case 'base64-decode': {
      const bin = atob(input.trim().replace(/\s+/g, ''));
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    case 'url-encode':
      return encodeURIComponent(input);
    case 'url-decode':
      return decodeURIComponent(input);
    case 'utf8-hex-encode': {
      const bytes = new TextEncoder().encode(input);
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' ');
    }
    case 'utf8-hex-decode': {
      const clean = input.replace(/[^0-9a-fA-F]/g, '');
      if (clean.length % 2 !== 0) {
        throw new Error('HEX string must contain an even number of hexadecimal characters.');
      }
      const bytes = new Uint8Array(clean.length / 2);
      for (let i = 0; i < clean.length; i += 2) {
        bytes[i / 2] = Number.parseInt(clean.slice(i, i + 2), 16);
      }
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    case 'unicode-escape': {
      return Array.from(input)
        .map(ch => {
          const cp = ch.codePointAt(0)!;
          if (cp <= 0x7f && ch >= ' ' && ch <= '~') return ch;
          if (cp <= 0xffff) return `\\u${cp.toString(16).padStart(4, '0')}`;
          return `\\u{${cp.toString(16)}}`;
        })
        .join('');
    }
    case 'unicode-unescape': {
      return input
        .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex: string) =>
          String.fromCodePoint(Number.parseInt(hex, 16))
        )
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
          String.fromCharCode(Number.parseInt(hex, 16))
        );
    }
  }
}

export async function digestTextSha(input: string, algo: 'SHA-256' | 'SHA-512'): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest(algo, bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export interface StructuredDiffRow {
  type: 'same' | 'added' | 'removed';
  origNum: number | null;
  modNum: number | null;
  text: string;
}

export interface StructuredDiffResult {
  rows: StructuredDiffRow[];
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
}

function splitDiffHunkLines(value: string): string[] {
  if (!value) return [];
  const normalized = value.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function normalizeDiffInput(value: string): string {
  return value.replace(/\r\n?/g, '\n');
}

export function computeLineDiff(
  original: string,
  modified: string
): {
  hunks: Change[];
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
} {
  if (
    original.length > DEV_STUDIO_LIMITS.maxDiffInputChars ||
    modified.length > DEV_STUDIO_LIMITS.maxDiffInputChars
  ) {
    throw new Error(
      `Diff inputs exceed ${DEV_STUDIO_LIMITS.maxDiffInputChars.toLocaleString()} characters.`
    );
  }
  const normOrig = normalizeDiffInput(original);
  const normMod = normalizeDiffInput(modified);
  if (!normOrig && !normMod) {
    return { hunks: [], addedLines: 0, removedLines: 0, unchangedLines: 0 };
  }
  const hunks = diffLines(normOrig, normMod);
  let addedLines = 0;
  let removedLines = 0;
  let unchangedLines = 0;
  for (const h of hunks) {
    const count = splitDiffHunkLines(h.value).length;
    if (h.added) addedLines += count;
    else if (h.removed) removedLines += count;
    else unchangedLines += count;
  }
  return { hunks, addedLines, removedLines, unchangedLines };
}

export function computeStructuredLineDiff(
  original: string,
  modified: string
): StructuredDiffResult {
  const { hunks, addedLines, removedLines, unchangedLines } = computeLineDiff(original, modified);
  const rows: StructuredDiffRow[] = [];
  let origNum = 1;
  let modNum = 1;

  for (const h of hunks) {
    const lines = splitDiffHunkLines(h.value);
    for (const text of lines) {
      if (h.added) {
        rows.push({ type: 'added', origNum: null, modNum: modNum++, text });
      } else if (h.removed) {
        rows.push({ type: 'removed', origNum: origNum++, modNum: null, text });
      } else {
        rows.push({ type: 'same', origNum: origNum++, modNum: modNum++, text });
      }
    }
  }

  return { rows, addedLines, removedLines, unchangedLines };
}

const SENSITIVE_ENV_KEY_RE =
  /(secret|token|key|password|passwd|pwd|auth|private|credential|cookie|session|dsn|uri|database_url|webhook)/i;
const SENSITIVE_ENV_VAL_RE = /^(?:sk_|pk_|ghp_|gho_|xoxb-|AIza|eyJ[A-Za-z0-9_-]{8,}|postgres:\/\/|mongodb(?:\+srv)?:\/\/)/;

function maskEnvValue(val: string): string {
  if (val.length <= 4) return '••••';
  return `${val.slice(0, 2)}${'•'.repeat(Math.min(10, Math.max(4, val.length - 4)))}${val.slice(-2)}`;
}

export function parseEnvRecord(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = normalized.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = normalized.slice(0, eqIdx).trim();
    let val = normalized.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function compareEnvFiles(leftRaw: string, rightRaw: string): EnvDiffRow[] {
  const left = parseEnvRecord(leftRaw);
  const right = parseEnvRecord(rightRaw);
  const keys = Array.from(new Set([...Object.keys(left), ...Object.keys(right)])).sort();

  return keys.map(key => {
    const hasL = Object.prototype.hasOwnProperty.call(left, key);
    const hasR = Object.prototype.hasOwnProperty.call(right, key);
    const lVal = hasL ? left[key]! : null;
    const rVal = hasR ? right[key]! : null;
    const isSensitive =
      SENSITIVE_ENV_KEY_RE.test(key) ||
      (lVal !== null && SENSITIVE_ENV_VAL_RE.test(lVal)) ||
      (rVal !== null && SENSITIVE_ENV_VAL_RE.test(rVal));

    let status: EnvDiffRow['status'] = 'same';
    if (!hasL && hasR) status = 'added';
    else if (hasL && !hasR) status = 'removed';
    else if (lVal !== rVal) status = 'changed';

    return {
      key,
      status,
      leftValue: lVal,
      rightValue: rVal,
      maskedLeft: lVal === null ? null : isSensitive ? maskEnvValue(lVal) : lVal,
      maskedRight: rVal === null ? null : isSensitive ? maskEnvValue(rVal) : rVal,
      isSensitive,
    };
  });
}

function normalizeLogLevel(rawLevel: string): ParsedLogRecord['level'] {
  const lower = rawLevel.trim().toLowerCase();
  if (lower.includes('err') || lower === 'fatal' || lower === 'crit' || lower === '50' || lower === '60') {
    return 'error';
  }
  if (lower.includes('warn') || lower === '40') return 'warn';
  if (lower.includes('info') || lower === '30') return 'info';
  if (lower.includes('debug') || lower.includes('trace') || lower === '20' || lower === '10') {
    return 'debug';
  }
  return 'unknown';
}

export function analyzeLogs(rawLogs: string): {
  records: ParsedLogRecord[];
  counts: Record<ParsedLogRecord['level'], number>;
  jsonCount: number;
  truncated: boolean;
} {
  const lines = rawLogs.split(/\r?\n/);
  const truncated = lines.length > DEV_STUDIO_LIMITS.maxLogLines;
  const slice = truncated ? lines.slice(0, DEV_STUDIO_LIMITS.maxLogLines) : lines;

  const counts: Record<ParsedLogRecord['level'], number> = {
    error: 0,
    warn: 0,
    info: 0,
    debug: 0,
    unknown: 0,
  };
  let jsonCount = 0;
  const records: ParsedLogRecord[] = [];

  slice.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        jsonCount += 1;
        const lvlRaw = String(obj.level ?? obj.severity ?? obj.lvl ?? 'info');
        const level = normalizeLogLevel(lvlRaw);
        const tsRaw = obj.timestamp ?? obj.time ?? obj.ts ?? obj.date ?? null;
        const msgRaw = obj.message ?? obj.msg ?? obj.error ?? trimmed;
        counts[level] += 1;
        records.push({
          lineNumber: idx + 1,
          level,
          timestamp: tsRaw !== null ? String(tsRaw) : null,
          message: String(msgRaw),
          raw: rawLine,
          jsonFields: obj,
        });
        return;
      } catch {
        // Fallback to plaintext log parser
      }
    }

    const lvlMatch = trimmed.match(/\b(FATAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)\b/i);
    const tsMatch = trimmed.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/);
    const level = lvlMatch ? normalizeLogLevel(lvlMatch[1]!) : 'unknown';
    counts[level] += 1;
    records.push({
      lineNumber: idx + 1,
      level,
      timestamp: tsMatch ? tsMatch[0] : null,
      message: trimmed,
      raw: rawLine,
    });
  });

  return { records, counts, jsonCount, truncated };
}
