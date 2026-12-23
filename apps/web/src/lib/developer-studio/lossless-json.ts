export interface JsonSyntaxErrorDetails {
  message: string;
  offset: number;
  line: number;
  column: number;
}

export interface JsonDuplicateKeyWarning {
  key: string;
  path: string;
  line: number;
  column: number;
}

export interface JsonPrecisionHazard {
  kind: 'unsafe-integer' | 'non-finite-number' | 'duplicate-key';
  rawToken: string;
  path: string;
  line: number;
  column: number;
  message: string;
}

export type JsonToken =
  | { kind: 'brace-open' | 'brace-close' | 'bracket-open' | 'bracket-close' | 'colon' | 'comma'; raw: string; offset: number; line: number; column: number }
  | { kind: 'string' | 'number' | 'boolean' | 'null'; raw: string; offset: number; line: number; column: number; isKey?: boolean };

export interface LosslessJsonAnalysis {
  ok: boolean;
  tokens: JsonToken[];
  duplicateWarnings: JsonDuplicateKeyWarning[];
  precisionHazards: JsonPrecisionHazard[];
  error?: JsonSyntaxErrorDetails;
}

const MAX_JSON_DEPTH = 4096;

interface ContainerFrame {
  type: 'object' | 'array';
  // Expecting first value/key-or-close, or after-value (comma or close), or after-comma, or after-key (colon)
  expect: 'key-or-close' | 'key' | 'colon' | 'value' | 'value-or-close' | 'comma-or-close';
  keys: Set<string>;
  lastKey?: string;
  path: string;
  index: number;
}

function makeSyntaxError(
  raw: string,
  offset: number,
  message: string
): JsonSyntaxErrorDetails {
  let line = 1;
  let col = 1;
  const clamped = Math.max(0, Math.min(offset, raw.length));
  for (let i = 0; i < clamped; i++) {
    if (raw.charCodeAt(i) === 10) {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
  }
  return {
    message: `${message} at line ${line} column ${col} (position ${clamped})`,
    offset: clamped,
    line,
    column: col,
  };
}

function isJsonWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) ||
    (code >= 97 && code <= 102)
  );
}

function checkNumberPrecisionHazard(
  token: string,
  path: string,
  line: number,
  column: number
): JsonPrecisionHazard | null {
  const num = Number(token);
  if (!Number.isFinite(num)) {
    return {
      kind: 'non-finite-number',
      rawToken: token,
      path,
      line,
      column,
      message: `Number "${token}" at ${path} (line ${line}, col ${column}) overflows IEEE-754 finite numbers and cannot be represented in JS Number without becoming null/Infinity.`,
    };
  }
  // Exact integer token check: e.g. 9007199254740993 or -12345678901234567890
  if (/^-?(0|[1-9]\d*)$/.test(token)) {
    try {
      const bi = BigInt(token);
      if (bi > BigInt(Number.MAX_SAFE_INTEGER) || bi < BigInt(Number.MIN_SAFE_INTEGER)) {
        return {
          kind: 'unsafe-integer',
          rawToken: token,
          path,
          line,
          column,
          message: `Integer "${token}" at ${path} (line ${line}, col ${column}) exceeds JS Number.MAX_SAFE_INTEGER and loses precision if converted to a JS Number.`,
        };
      }
    } catch {
      // fallback
    }
  } else {
    // Decimal/scientific literal whose parsed value does not even retain distinct rounding or trailing decimal fidelity
    // Note: normal finite decimals like 1.4, 3.8 round-trip numerically in YAML/TOML; flag overflow/underflow to 0 when non-zero
    if (num === 0 && !/^-?0(\.0+)?([eE][+-]?0+)?$/.test(token)) {
      return {
        kind: 'unsafe-integer',
        rawToken: token,
        path,
        line,
        column,
        message: `Numeric literal "${token}" at ${path} (line ${line}, col ${column}) underflows IEEE-754 Number to 0.`,
      };
    }
  }
  return null;
}

/**
 * Single-pass RFC 8259 iterative tokenizer, syntax validator, duplicate-key detector,
 * and IEEE-754 precision-hazard analyzer that never alters numeric literals, escapes,
 * duplicate keys, or member ordering.
 */
export function analyzeJsonLossless(raw: string): LosslessJsonAnalysis {
  const tokens: JsonToken[] = [];
  const duplicateWarnings: JsonDuplicateKeyWarning[] = [];
  const precisionHazards: JsonPrecisionHazard[] = [];
  const stack: ContainerFrame[] = [];

  const n = raw.length;
  let i = 0;
  let line = 1;
  let col = 1;
  let rootSeen = false;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < n; k++) {
      if (raw.charCodeAt(i) === 10) {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      i += 1;
    }
  };

  const skipWhitespace = () => {
    while (i < n && isJsonWhitespace(raw.charCodeAt(i))) {
      advance(1);
    }
  };

  const scanString = (): { rawToken: string; offset: number; line: number; column: number } | { error: JsonSyntaxErrorDetails } => {
    const startOffset = i;
    const startLine = line;
    const startCol = col;
    advance(1); // opening "
    while (i < n) {
      const ch = raw.charCodeAt(i);
      if (ch === 34) {
        advance(1); // closing "
        return {
          rawToken: raw.slice(startOffset, i),
          offset: startOffset,
          line: startLine,
          column: startCol,
        };
      }
      if (ch < 0x20) {
        return { error: makeSyntaxError(raw, i, 'Unescaped control character in string literal') };
      }
      if (ch === 92) {
        // backslash escape
        advance(1);
        if (i >= n) {
          return { error: makeSyntaxError(raw, startOffset, 'Unterminated string escape sequence') };
        }
        const esc = raw.charCodeAt(i);
        // " \ / b f n r t
        if (
          esc === 34 ||
          esc === 92 ||
          esc === 47 ||
          esc === 98 ||
          esc === 102 ||
          esc === 110 ||
          esc === 114 ||
          esc === 116
        ) {
          advance(1);
        } else if (esc === 117) {
          // \uXXXX
          advance(1);
          for (let h = 0; h < 4; h++) {
            if (i >= n || !isHexDigit(raw.charCodeAt(i))) {
              return { error: makeSyntaxError(raw, i, 'Invalid Unicode escape \\uXXXX in string literal') };
            }
            advance(1);
          }
        } else {
          return { error: makeSyntaxError(raw, i, `Invalid escape sequence "\\${raw[i]}" in string literal`) };
        }
      } else {
        advance(1);
      }
    }
    return { error: makeSyntaxError(raw, startOffset, 'Unterminated string literal') };
  };

  const scanNumber = (): { rawToken: string; offset: number; line: number; column: number } | { error: JsonSyntaxErrorDetails } => {
    const startOffset = i;
    const startLine = line;
    const startCol = col;
    if (raw.charCodeAt(i) === 45) {
      // '-'
      advance(1);
    }
    if (i >= n || !isDigit(raw.charCodeAt(i))) {
      return { error: makeSyntaxError(raw, startOffset, 'Invalid JSON number literal') };
    }
    if (raw.charCodeAt(i) === 48) {
      // '0' cannot be followed immediately by another digit
      advance(1);
      if (i < n && isDigit(raw.charCodeAt(i))) {
        return { error: makeSyntaxError(raw, i, 'Leading zeros are not allowed in JSON numbers') };
      }
    } else {
      while (i < n && isDigit(raw.charCodeAt(i))) {
        advance(1);
      }
    }

    if (i < n && raw.charCodeAt(i) === 46) {
      // '.'
      advance(1);
      if (i >= n || !isDigit(raw.charCodeAt(i))) {
        return { error: makeSyntaxError(raw, i, 'Decimal point must be followed by digits in JSON number') };
      }
      while (i < n && isDigit(raw.charCodeAt(i))) {
        advance(1);
      }
    }

    if (i < n && (raw.charCodeAt(i) === 101 || raw.charCodeAt(i) === 69)) {
      // 'e' or 'E'
      advance(1);
      if (i < n && (raw.charCodeAt(i) === 43 || raw.charCodeAt(i) === 45)) {
        advance(1);
      }
      if (i >= n || !isDigit(raw.charCodeAt(i))) {
        return { error: makeSyntaxError(raw, i, 'Exponent must contain digits in JSON number') };
      }
      while (i < n && isDigit(raw.charCodeAt(i))) {
        advance(1);
      }
    }

    return {
      rawToken: raw.slice(startOffset, i),
      offset: startOffset,
      line: startLine,
      column: startCol,
    };
  };

  const currentMemberPath = (): string => {
    const top = stack[stack.length - 1];
    if (!top) return '$';
    if (top.type === 'object') {
      const k = top.lastKey ?? '';
      return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? `${top.path}.${k}` : `${top.path}[${JSON.stringify(k)}]`;
    }
    return `${top.path}[${top.index}]`;
  };

  const fail = (offset: number, message: string): LosslessJsonAnalysis => ({
    ok: false,
    tokens: [],
    duplicateWarnings: [],
    precisionHazards: [],
    error: makeSyntaxError(raw, offset, message),
  });

  const completeValueInParent = () => {
    const parent = stack[stack.length - 1];
    if (!parent) {
      rootSeen = true;
    } else if (parent.type === 'object') {
      parent.expect = 'comma-or-close';
    } else {
      parent.index += 1;
      parent.expect = 'comma-or-close';
    }
  };

  skipWhitespace();
  if (i >= n) {
    return fail(0, 'JSON input is empty');
  }

  while (i < n) {
    skipWhitespace();
    if (i >= n) break;

    const top = stack[stack.length - 1];
    if (!top && rootSeen) {
      return fail(i, `Unexpected token "${raw[i]}" after root JSON value`);
    }

    const ch = raw.charCodeAt(i);
    const curOffset = i;
    const curLine = line;
    const curCol = col;

    // Container expectation checks
    if (top?.type === 'object') {
      if (top.expect === 'key-or-close') {
        if (ch === 125) {
          // '}'
          advance(1);
          tokens.push({ kind: 'brace-close', raw: '}', offset: curOffset, line: curLine, column: curCol });
          stack.pop();
          completeValueInParent();
          continue;
        }
        if (ch !== 34) {
          return fail(i, 'Expected string property name or "}" in JSON object');
        }
      } else if (top.expect === 'key') {
        if (ch !== 34) {
          return fail(i, 'Expected string property name after "," in JSON object (trailing commas are not allowed)');
        }
      } else if (top.expect === 'colon') {
        if (ch !== 58) {
          return fail(i, 'Expected ":" after object property name');
        }
        advance(1);
        tokens.push({ kind: 'colon', raw: ':', offset: curOffset, line: curLine, column: curCol });
        top.expect = 'value';
        continue;
      } else if (top.expect === 'comma-or-close') {
        if (ch === 44) {
          advance(1);
          tokens.push({ kind: 'comma', raw: ',', offset: curOffset, line: curLine, column: curCol });
          top.expect = 'key';
          continue;
        }
        if (ch === 125) {
          advance(1);
          tokens.push({ kind: 'brace-close', raw: '}', offset: curOffset, line: curLine, column: curCol });
          stack.pop();
          completeValueInParent();
          continue;
        }
        return fail(i, 'Expected "," or "}" after object property value');
      }
    } else if (top?.type === 'array') {
      if (top.expect === 'value-or-close') {
        if (ch === 93) {
          // ']'
          advance(1);
          tokens.push({ kind: 'bracket-close', raw: ']', offset: curOffset, line: curLine, column: curCol });
          stack.pop();
          completeValueInParent();
          continue;
        }
      } else if (top.expect === 'comma-or-close') {
        if (ch === 44) {
          advance(1);
          tokens.push({ kind: 'comma', raw: ',', offset: curOffset, line: curLine, column: curCol });
          top.expect = 'value';
          continue;
        }
        if (ch === 93) {
          advance(1);
          tokens.push({ kind: 'bracket-close', raw: ']', offset: curOffset, line: curLine, column: curCol });
          stack.pop();
          completeValueInParent();
          continue;
        }
        return fail(i, 'Expected "," or "]" after array element');
      } else if (top.expect === 'value' && ch === 93) {
        return fail(i, 'Trailing comma is not allowed before "]" in JSON array');
      }
    }

    // Object key string parsing
    if (top?.type === 'object' && (top.expect === 'key-or-close' || top.expect === 'key')) {
      const scanned = scanString();
      if ('error' in scanned) {
        return { ok: false, tokens: [], duplicateWarnings: [], precisionHazards: [], error: scanned.error };
      }
      const decodedKey = JSON.parse(scanned.rawToken) as string;
      const memberPath = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(decodedKey)
        ? `${top.path}.${decodedKey}`
        : `${top.path}[${JSON.stringify(decodedKey)}]`;
      if (top.keys.has(decodedKey)) {
        duplicateWarnings.push({
          key: decodedKey,
          path: memberPath,
          line: scanned.line,
          column: scanned.column,
        });
        precisionHazards.push({
          kind: 'duplicate-key',
          rawToken: scanned.rawToken,
          path: memberPath,
          line: scanned.line,
          column: scanned.column,
          message: `Duplicate key "${decodedKey}" at ${memberPath} (line ${scanned.line}, col ${scanned.column}) would overwrite an earlier value during object conversion.`,
        });
      }
      top.keys.add(decodedKey);
      top.lastKey = decodedKey;
      top.expect = 'colon';
      tokens.push({
        kind: 'string',
        raw: scanned.rawToken,
        offset: scanned.offset,
        line: scanned.line,
        column: scanned.column,
        isKey: true,
      });
      continue;
    }

    // Value parsing (root, object value, or array element)
    if (ch === 123) {
      // '{'
      if (stack.length >= MAX_JSON_DEPTH) {
        return fail(i, `JSON nesting exceeds maximum depth (${MAX_JSON_DEPTH})`);
      }
      const nextPath = currentMemberPath();
      advance(1);
      tokens.push({ kind: 'brace-open', raw: '{', offset: curOffset, line: curLine, column: curCol });
      stack.push({
        type: 'object',
        expect: 'key-or-close',
        keys: new Set<string>(),
        path: nextPath,
        index: 0,
      });
      continue;
    }

    if (ch === 91) {
      // '['
      if (stack.length >= MAX_JSON_DEPTH) {
        return fail(i, `JSON nesting exceeds maximum depth (${MAX_JSON_DEPTH})`);
      }
      const nextPath = currentMemberPath();
      advance(1);
      tokens.push({ kind: 'bracket-open', raw: '[', offset: curOffset, line: curLine, column: curCol });
      stack.push({
        type: 'array',
        expect: 'value-or-close',
        keys: new Set<string>(),
        path: nextPath,
        index: 0,
      });
      continue;
    }

    if (ch === 34) {
      // '"'
      const scanned = scanString();
      if ('error' in scanned) {
        return { ok: false, tokens: [], duplicateWarnings: [], precisionHazards: [], error: scanned.error };
      }
      tokens.push({
        kind: 'string',
        raw: scanned.rawToken,
        offset: scanned.offset,
        line: scanned.line,
        column: scanned.column,
      });
      completeValueInParent();
      continue;
    }

    if (ch === 45 || isDigit(ch)) {
      const valPath = currentMemberPath();
      const scanned = scanNumber();
      if ('error' in scanned) {
        return { ok: false, tokens: [], duplicateWarnings: [], precisionHazards: [], error: scanned.error };
      }
      const hazard = checkNumberPrecisionHazard(
        scanned.rawToken,
        valPath,
        scanned.line,
        scanned.column
      );
      if (hazard) {
        precisionHazards.push(hazard);
      }
      tokens.push({
        kind: 'number',
        raw: scanned.rawToken,
        offset: scanned.offset,
        line: scanned.line,
        column: scanned.column,
      });
      completeValueInParent();
      continue;
    }

    if (raw.startsWith('true', i)) {
      advance(4);
      tokens.push({ kind: 'boolean', raw: 'true', offset: curOffset, line: curLine, column: curCol });
      completeValueInParent();
      continue;
    }

    if (raw.startsWith('false', i)) {
      advance(5);
      tokens.push({ kind: 'boolean', raw: 'false', offset: curOffset, line: curLine, column: curCol });
      completeValueInParent();
      continue;
    }

    if (raw.startsWith('null', i)) {
      advance(4);
      tokens.push({ kind: 'null', raw: 'null', offset: curOffset, line: curLine, column: curCol });
      completeValueInParent();
      continue;
    }

    return fail(i, `Unexpected character "${raw[i]}" in JSON`);
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return fail(n, `Unexpected end of JSON input (expected closing ${unclosed?.type === 'object' ? '"}"' : '"]"'})`);
  }

  if (!rootSeen) {
    return fail(0, 'JSON input is empty');
  }

  return {
    ok: true,
    tokens,
    duplicateWarnings,
    precisionHazards,
  };
}

/**
 * Formats validated JSON tokens purely by updating whitespace outside string literals.
 * Never evaluates numeric literals via Number(), never alters decimal trailing zeroes,
 * never resolves duplicate keys, and never reorders keys.
 */
export function formatJsonFromTokens(
  tokens: JsonToken[],
  indent: 2 | 4 | 'minify' = 2
): string {
  if (indent === 'minify') {
    return tokens.map(t => t.raw).join('');
  }

  const out: string[] = [];
  const spaceUnit = ' '.repeat(indent);
  let depth = 0;

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx]!;
    const next = tokens[idx + 1];

    switch (tok.kind) {
      case 'brace-open':
      case 'bracket-open': {
        out.push(tok.raw);
        const isEmpty =
          (tok.kind === 'brace-open' && next?.kind === 'brace-close') ||
          (tok.kind === 'bracket-open' && next?.kind === 'bracket-close');
        if (!isEmpty) {
          depth += 1;
          out.push('\n', spaceUnit.repeat(depth));
        }
        break;
      }
      case 'brace-close':
      case 'bracket-close': {
        const prev = tokens[idx - 1];
        const wasEmpty =
          (tok.kind === 'brace-close' && prev?.kind === 'brace-open') ||
          (tok.kind === 'bracket-close' && prev?.kind === 'bracket-open');
        if (!wasEmpty) {
          depth = Math.max(0, depth - 1);
          out.push('\n', spaceUnit.repeat(depth));
        }
        out.push(tok.raw);
        break;
      }
      case 'colon':
        out.push(': ');
        break;
      case 'comma':
        out.push(',\n', spaceUnit.repeat(depth));
        break;
      default:
        out.push(tok.raw);
        break;
    }
  }

  return out.join('');
}

export interface LosslessFormatResult {
  ok: boolean;
  formatted: string;
  duplicateWarnings: JsonDuplicateKeyWarning[];
  precisionHazards: JsonPrecisionHazard[];
  error?: JsonSyntaxErrorDetails;
}

export function formatJsonLossless(
  raw: string,
  indent: 2 | 4 | 'minify' = 2
): LosslessFormatResult {
  const analysis = analyzeJsonLossless(raw);
  if (!analysis.ok) {
    return {
      ok: false,
      formatted: '',
      duplicateWarnings: [],
      precisionHazards: [],
      error: analysis.error,
    };
  }
  return {
    ok: true,
    formatted: formatJsonFromTokens(analysis.tokens, indent),
    duplicateWarnings: analysis.duplicateWarnings,
    precisionHazards: analysis.precisionHazards,
  };
}

/**
 * Extracts raw non-whitespace JSON token strings (preserving spaces inside quoted strings)
 * for strict lossless formatting invariance verification.
 */
export function extractNonWhitespaceJsonTokens(raw: string): string[] {
  const analysis = analyzeJsonLossless(raw);
  if (!analysis.ok) {
    throw new Error(analysis.error?.message || 'Invalid JSON');
  }
  return analysis.tokens.map(t => t.raw);
}

/**
 * Converts lossless JSON duplicate/overflow hazards into a readable refusal message when
 * an operation relies on JavaScript Object / Number coercion (e.g. JSON -> YAML/TOML/CSV or Diff).
 */
export function explainLossyJsonBlockReason(raw: string): string | null {
  const analysis = analyzeJsonLossless(raw);
  if (!analysis.ok || analysis.precisionHazards.length === 0) return null;
  const first = analysis.precisionHazards[0]!;
  return `Blocked to preserve exact values: ${first.message} Use lossless JSON formatting/minifying instead.`;
}
