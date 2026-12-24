/**
 * Safe, zero-dependency, browser-local SQL lexer & formatter.
 *
 * Guarantees by construction that quoted string literals, quoted identifiers,
 * dollar-quoted strings, line comments (with terminating newlines), block comments,
 * numeric literals, and parameter placeholders are emitted verbatim and never
 * modified, split, or uppercased.
 *
 * Never executes SQL.
 */

export type SqlTokenType =
  | 'string'
  | 'identifier'
  | 'line_comment'
  | 'block_comment'
  | 'placeholder'
  | 'number'
  | 'word'
  | 'punct'
  | 'operator'
  | 'whitespace'
  | 'newline';

export interface SqlToken {
  type: SqlTokenType;
  value: string;
  start: number;
  end: number;
}

export interface SqlFormatResult {
  ok: boolean;
  formatted: string;
  error: string | null;
  warnings: string[];
}

const SINGLE_KEYWORDS = new Set([
  'SELECT',
  'DISTINCT',
  'ALL',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'TRUE',
  'FALSE',
  'AS',
  'ON',
  'USING',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'NATURAL',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'GROUP',
  'BY',
  'HAVING',
  'ORDER',
  'ASC',
  'DESC',
  'NULLS',
  'FIRST',
  'LAST',
  'LIMIT',
  'OFFSET',
  'FETCH',
  'NEXT',
  'ROWS',
  'ROW',
  'ONLY',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'TABLE',
  'VIEW',
  'INDEX',
  'UNIQUE',
  'PRIMARY',
  'KEY',
  'FOREIGN',
  'REFERENCES',
  'CONSTRAINT',
  'CHECK',
  'DEFAULT',
  'AUTOINCREMENT',
  'IF',
  'EXISTS',
  'REPLACE',
  'IGNORE',
  'CONFLICT',
  'DO',
  'NOTHING',
  'RETURNING',
  'WITH',
  'RECURSIVE',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'BETWEEN',
  'LIKE',
  'ILIKE',
  'ESCAPE',
  'CAST',
  'OVER',
  'PARTITION',
  'WINDOW',
  'RANGE',
  'UNBOUNDED',
  'PRECEDING',
  'FOLLOWING',
  'CURRENT',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'TRANSACTION',
  'EXPLAIN',
  'ANALYZE',
  'PRAGMA',
  'VACUUM',
]);

// Multi-word sequences that start a new top-level clause
const CLAUSE_BREAK_SEQUENCES = [
  ['LEFT', 'OUTER', 'JOIN'],
  ['RIGHT', 'OUTER', 'JOIN'],
  ['FULL', 'OUTER', 'JOIN'],
  ['INNER', 'JOIN'],
  ['LEFT', 'JOIN'],
  ['RIGHT', 'JOIN'],
  ['FULL', 'JOIN'],
  ['CROSS', 'JOIN'],
  ['NATURAL', 'JOIN'],
  ['ORDER', 'BY'],
  ['GROUP', 'BY'],
  ['UNION', 'ALL'],
  ['INSERT', 'INTO'],
  ['INSERT', 'OR', 'IGNORE', 'INTO'],
  ['INSERT', 'OR', 'REPLACE', 'INTO'],
  ['DELETE', 'FROM'],
  ['WITH', 'RECURSIVE'],
  ['SELECT'],
  ['FROM'],
  ['WHERE'],
  ['HAVING'],
  ['LIMIT'],
  ['OFFSET'],
  ['JOIN'],
  ['VALUES'],
  ['SET'],
  ['UNION'],
  ['INTERSECT'],
  ['EXCEPT'],
  ['RETURNING'],
  ['WITH'],
  ['UPDATE'],
];

const INDENTED_CLAUSE_KEYWORDS = new Set(['AND', 'OR', 'WHEN', 'THEN', 'ELSE']);

const TWO_CHAR_OPS = new Set(['!=', '<>', '<=', '>=', '||', '::', '->', '<<', '>>', '+=', '-=', '==']);

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isPrefixedStringStart(sql: string, i: number): number {
  const ch = sql[i]!;
  const next = sql[i + 1];
  if ((ch === 'N' || ch === 'n' || ch === 'E' || ch === 'e' || ch === 'B' || ch === 'b' || ch === 'X' || ch === 'x') && next === "'") {
    return 1;
  }
  if ((ch === 'U' || ch === 'u') && next === '&' && sql[i + 2] === "'") {
    return 2;
  }
  return 0;
}

export function tokenizeSql(sql: string): { ok: true; tokens: SqlToken[] } | { ok: false; error: string } {
  const tokens: SqlToken[] = [];
  const len = sql.length;
  let i = 0;

  while (i < len) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    // Newline (preserve CRLF normalized to LF as boundary)
    if (ch === '\r') {
      const end = next === '\n' ? i + 2 : i + 1;
      tokens.push({ type: 'newline', value: '\n', start: i, end });
      i = end;
      continue;
    }
    if (ch === '\n') {
      tokens.push({ type: 'newline', value: '\n', start: i, end: i + 1 });
      i++;
      continue;
    }

    // Horizontal whitespace
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      const start = i;
      while (i < len && (sql[i] === ' ' || sql[i] === '\t' || sql[i] === '\f' || sql[i] === '\v')) {
        i++;
      }
      tokens.push({ type: 'whitespace', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Single-line comment: -- ... (stops before \r or \n)
    if (ch === '-' && next === '-') {
      const start = i;
      i += 2;
      while (i < len && sql[i] !== '\n' && sql[i] !== '\r') i++;
      tokens.push({ type: 'line_comment', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // MySQL hash line comment: # ...
    if (ch === '#') {
      const start = i;
      i++;
      while (i < len && sql[i] !== '\n' && sql[i] !== '\r') i++;
      tokens.push({ type: 'line_comment', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Block comment: /* ... */ (supports nested comments safely)
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      let depth = 1;
      while (i < len && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      if (depth > 0) {
        return {
          ok: false,
          error: `Unterminated block comment starting at character ${start + 1}. Add a closing "*/" before formatting.`,
        };
      }
      tokens.push({ type: 'block_comment', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Dollar-quoted string ($tag$...$tag$)
    if (ch === '$') {
      const rest = sql.slice(i);
      const tagMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
      if (tagMatch) {
        const tag = tagMatch[0]!;
        const start = i;
        const closeIdx = sql.indexOf(tag, i + tag.length);
        if (closeIdx === -1) {
          return {
            ok: false,
            error: `Unterminated dollar-quoted string (${tag}) starting at character ${start + 1}.`,
          };
        }
        i = closeIdx + tag.length;
        tokens.push({ type: 'string', value: sql.slice(start, i), start, end: i });
        continue;
      }
      // Positional placeholder: $1, $2
      const posMatch = /^\$\d+/.exec(rest);
      if (posMatch) {
        const start = i;
        i += posMatch[0]!.length;
        tokens.push({ type: 'placeholder', value: sql.slice(start, i), start, end: i });
        continue;
      }
    }

    // Single-quoted string literal (including optional prefix N'...', E'...', X'...', B'...', U&'...')
    const prefixLen = isPrefixedStringStart(sql, i);
    if (ch === "'" || prefixLen > 0) {
      const start = i;
      const isEscapeString = (ch === 'E' || ch === 'e') && prefixLen === 1;
      i += prefixLen + 1; // skip optional prefix and opening '
      let closed = false;
      while (i < len) {
        const c = sql[i]!;
        if (c === "'") {
          if (sql[i + 1] === "'") {
            i += 2; // doubled single quote ''
            continue;
          }
          i++;
          closed = true;
          break;
        }
        if (c === '\\' && (isEscapeString || (sql[i + 1] === "'" && sql[i + 2] !== "'") || sql[i + 1] === '\\')) {
          i += 2;
          continue;
        }
        i++;
      }
      if (!closed) {
        return {
          ok: false,
          error: `Unterminated string literal starting at character ${start + 1}. Add a closing single quote (').`,
        };
      }
      tokens.push({ type: 'string', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Double-quoted identifier ("...")
    if (ch === '"') {
      const start = i;
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return {
          ok: false,
          error: `Unterminated quoted identifier starting at character ${start + 1}. Add a closing double quote (").`,
        };
      }
      tokens.push({ type: 'identifier', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Backtick-quoted identifier (`...`)
    if (ch === '`') {
      const start = i;
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === '`') {
          if (sql[i + 1] === '`') {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return {
          ok: false,
          error: `Unterminated backtick identifier starting at character ${start + 1}.`,
        };
      }
      tokens.push({ type: 'identifier', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Bracket-quoted identifier ([...])
    if (ch === '[') {
      const start = i;
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === ']') {
          if (sql[i + 1] === ']') {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return {
          ok: false,
          error: `Unterminated bracket identifier starting at character ${start + 1}.`,
        };
      }
      tokens.push({ type: 'identifier', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Named placeholders: :name, @name, or ?
    if (ch === '?') {
      tokens.push({ type: 'placeholder', value: '?', start: i, end: i + 1 });
      i++;
      continue;
    }
    if ((ch === ':' || ch === '@') && next && isIdentStart(next) && !(ch === ':' && sql[i - 1] === ':')) {
      const start = i;
      i += 2;
      while (i < len && isIdentPart(sql[i]!)) i++;
      tokens.push({ type: 'placeholder', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Numeric literal (including hex 0x..., decimals, scientific notation)
    if (isDigit(ch) || (ch === '.' && next && isDigit(next))) {
      const start = i;
      if (ch === '0' && (next === 'x' || next === 'X')) {
        i += 2;
        while (i < len && /[0-9a-fA-F]/.test(sql[i]!)) i++;
      } else {
        while (i < len && isDigit(sql[i]!)) i++;
        if (sql[i] === '.' && sql[i + 1] && isDigit(sql[i + 1]!)) {
          i++;
          while (i < len && isDigit(sql[i]!)) i++;
        }
        if (sql[i] === 'e' || sql[i] === 'E') {
          let j = i + 1;
          if (sql[j] === '+' || sql[j] === '-') j++;
          if (sql[j] && isDigit(sql[j]!)) {
            i = j;
            while (i < len && isDigit(sql[i]!)) i++;
          }
        }
      }
      tokens.push({ type: 'number', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Word (keyword or unquoted identifier)
    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(sql[i]!)) i++;
      tokens.push({ type: 'word', value: sql.slice(start, i), start, end: i });
      continue;
    }

    // Punctuation
    if (ch === '(' || ch === ')' || ch === ',' || ch === ';' || ch === '.') {
      tokens.push({ type: 'punct', value: ch, start: i, end: i + 1 });
      i++;
      continue;
    }

    // Operators (including ->> JSON path op)
    if (sql.slice(i, i + 3) === '->>') {
      tokens.push({ type: 'operator', value: '->>', start: i, end: i + 3 });
      i += 3;
      continue;
    }
    const two = sql.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'operator', value: two, start: i, end: i + 2 });
      i += 2;
      continue;
    }

    tokens.push({ type: 'operator', value: ch, start: i, end: i + 1 });
    i++;
  }

  return { ok: true, tokens };
}

function nextSignificantIndex(tokens: SqlToken[], from: number): number {
  for (let i = from; i < tokens.length; i++) {
    const t = tokens[i]!.type;
    if (t !== 'whitespace' && t !== 'newline') return i;
  }
  return -1;
}

function matchClauseSequence(tokens: SqlToken[], significantIndices: number[], pos: number): number {
  const firstIdx = significantIndices[pos];
  if (firstIdx === undefined) return 0;
  const firstTok = tokens[firstIdx]!;
  if (firstTok.type !== 'word') return 0;

  for (const seq of CLAUSE_BREAK_SEQUENCES) {
    if (pos + seq.length > significantIndices.length) continue;
    let matches = true;
    for (let k = 0; k < seq.length; k++) {
      const idx = significantIndices[pos + k]!;
      const tok = tokens[idx]!;
      if (tok.type !== 'word' || tok.value.toUpperCase() !== seq[k]) {
        matches = false;
        break;
      }
      // Do not treat qualified names (table.select) as clause keywords
      if (k === 0 && pos > 0) {
        const prevIdx = significantIndices[pos - 1]!;
        if (tokens[prevIdx]!.type === 'punct' && tokens[prevIdx]!.value === '.') {
          matches = false;
          break;
        }
      }
    }
    if (matches) return seq.length;
  }
  return 0;
}

function shouldAttachNoSpaceBefore(prev: SqlToken | null, curr: SqlToken): boolean {
  if (!prev) return true;
  if (curr.type === 'punct' && (curr.value === ',' || curr.value === ';' || curr.value === '.' || curr.value === ')')) {
    return true;
  }
  if (prev.type === 'punct' && (prev.value === '(' || prev.value === '.')) return true;
  if (curr.type === 'operator' && curr.value === '::') return true;
  if (prev.type === 'operator' && prev.value === '::') return true;
  if (prev.type === 'word' && curr.type === 'punct' && curr.value === '(') {
    // Keep function calls tight (COUNT(*), SUM(x)), add space after SQL keywords like IN (...)
    const up = prev.value.toUpperCase();
    return !SINGLE_KEYWORDS.has(up) || up === 'CAST' || up === 'EXISTS' || up === 'COALESCE';
  }
  return false;
}

export function formatSqlSafely(input: string, options?: { indentSize?: number }): SqlFormatResult {
  const indentUnit = ' '.repeat(Math.max(2, Math.min(8, options?.indentSize ?? 2)));
  if (!input.trim()) {
    return { ok: true, formatted: '', error: null, warnings: [] };
  }

  const lexed = tokenizeSql(input);
  if (!lexed.ok) {
    return { ok: false, formatted: '', error: lexed.error, warnings: [] };
  }

  const tokens = lexed.tokens;
  const warnings: string[] = [];

  // Validate balanced parentheses before formatting
  let parenCheck = 0;
  for (const tok of tokens) {
    if (tok.type === 'punct' && tok.value === '(') parenCheck++;
    if (tok.type === 'punct' && tok.value === ')') {
      parenCheck--;
      if (parenCheck < 0) {
        return {
          ok: false,
          formatted: '',
          error: `Unmatched closing parenthesis ")" at character ${tok.start + 1}.`,
          warnings: [],
        };
      }
    }
  }
  if (parenCheck > 0) {
    return {
      ok: false,
      formatted: '',
      error: `Unclosed parenthesis: ${parenCheck} opening "(" missing a matching ")".`,
      warnings: [],
    };
  }

  // Build list of significant (non-whitespace, non-newline) token indices
  const sig: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!.type;
    if (t !== 'whitespace' && t !== 'newline') {
      sig.push(i);
    }
  }

  // Track whether each '(' opened a subquery / nested clause
  const parenIsBlock: boolean[] = [];
  let indentLevel = 0;
  let caseDepth = 0;
  let out = '';
  let atLineStart = true;
  let pendingLineCommentBreak = false;
  let lastEmitted: SqlToken | null = null;
  let betweenCount = 0; // avoid breaking AND inside BETWEEN a AND b

  const writeIndent = () => {
    out += indentUnit.repeat(Math.max(0, indentLevel));
    atLineStart = true;
  };

  const newline = () => {
    // Trim trailing horizontal spaces only on non-comment lines
    if (!pendingLineCommentBreak) {
      out = out.replace(/[ \t]+$/, '');
    }
    out += '\n';
    pendingLineCommentBreak = false;
    atLineStart = true;
    lastEmitted = null;
    writeIndent();
  };

  const appendTokenText = (tok: SqlToken, text: string) => {
    if (!atLineStart && !shouldAttachNoSpaceBefore(lastEmitted, tok)) {
      out += ' ';
    }
    out += text;
    atLineStart = false;
    lastEmitted = tok;
  };

  let p = 0;
  while (p < sig.length) {
    const tokIdx = sig[p]!;
    const tok = tokens[tokIdx]!;

    // Track whether source had a newline immediately before this token (important for comments!)
    const prevSigIdx = p > 0 ? sig[p - 1]! : -1;
    let hadSourceNewlineBefore = false;
    for (let j = prevSigIdx + 1; j < tokIdx; j++) {
      if (tokens[j]!.type === 'newline') {
        hadSourceNewlineBefore = true;
        break;
      }
    }

    // ALWAYS break line after a line comment so the following SQL token is never commented out
    if (pendingLineCommentBreak) {
      newline();
    }

    // Emit line comment verbatim and flag mandatory newline after it
    if (tok.type === 'line_comment') {
      if (!atLineStart) {
        out += ' ';
      }
      out += tok.value;
      atLineStart = false;
      pendingLineCommentBreak = true;
      lastEmitted = tok;
      p++;
      continue;
    }

    // Emit block comment verbatim, preserving standalone line position if originally on its own line
    if (tok.type === 'block_comment') {
      if (hadSourceNewlineBefore && !atLineStart) {
        newline();
      }
      if (!atLineStart) out += ' ';
      out += tok.value;
      atLineStart = false;
      lastEmitted = tok;
      const nextIdx = nextSignificantIndex(tokens, tokIdx + 1);
      if (nextIdx !== -1) {
        let hadNlAfter = false;
        for (let j = tokIdx + 1; j < nextIdx; j++) {
          if (tokens[j]!.type === 'newline') {
            hadNlAfter = true;
            break;
          }
        }
        if (hadNlAfter) {
          newline();
        }
      }
      p++;
      continue;
    }

    // Statement terminator ';'
    if (tok.type === 'punct' && tok.value === ';') {
      out = out.replace(/[ \t]+$/, '');
      out += ';';
      atLineStart = false;
      lastEmitted = tok;
      indentLevel = 0;
      caseDepth = 0;
      parenIsBlock.length = 0;
      betweenCount = 0;
      if (p + 1 < sig.length) {
        out += '\n\n';
        atLineStart = true;
        lastEmitted = null;
      }
      p++;
      continue;
    }

    // Opening parenthesis '('
    if (tok.type === 'punct' && tok.value === '(') {
      const nextSig = p + 1 < sig.length ? tokens[sig[p + 1]!] : null;
      const isSubquery =
        nextSig?.type === 'word' &&
        (nextSig.value.toUpperCase() === 'SELECT' || nextSig.value.toUpperCase() === 'WITH');
      appendTokenText(tok, '(');
      parenIsBlock.push(Boolean(isSubquery));
      if (isSubquery) {
        indentLevel++;
        newline();
      }
      p++;
      continue;
    }

    // Closing parenthesis ')'
    if (tok.type === 'punct' && tok.value === ')') {
      const wasBlock = parenIsBlock.pop() ?? false;
      if (wasBlock) {
        indentLevel = Math.max(0, indentLevel - 1);
        newline();
      }
      appendTokenText(tok, ')');
      p++;
      continue;
    }

    // Check multi-word SQL clause breaks
    const seqLen = matchClauseSequence(tokens, sig, p);
    if (seqLen > 0) {
      const firstWord = tok.value.toUpperCase();
      if (!atLineStart) {
        // Keep SELECT directly at top or indented inside block; break before clauses
        newline();
      }
      for (let k = 0; k < seqLen; k++) {
        const wTok = tokens[sig[p + k]!]!;
        appendTokenText(wTok, wTok.value.toUpperCase());
      }
      if (firstWord === 'SELECT' || firstWord === 'WHERE') {
        betweenCount = 0;
      }
      p += seqLen;
      continue;
    }

    // Single-word SQL keywords & CASE / AND / OR indentation
    if (tok.type === 'word') {
      const prevTok = p > 0 ? tokens[sig[p - 1]!] : null;
      const isQualified = prevTok?.type === 'punct' && prevTok.value === '.';
      const up = tok.value.toUpperCase();

      if (!isQualified && up === 'BETWEEN') {
        betweenCount++;
        appendTokenText(tok, 'BETWEEN');
        p++;
        continue;
      }

      if (!isQualified && up === 'CASE') {
        caseDepth++;
        appendTokenText(tok, 'CASE');
        indentLevel++;
        p++;
        continue;
      }

      if (!isQualified && up === 'END' && caseDepth > 0) {
        caseDepth--;
        indentLevel = Math.max(0, indentLevel - 1);
        if (!atLineStart) newline();
        appendTokenText(tok, 'END');
        p++;
        continue;
      }

      if (!isQualified && up === 'AND' && betweenCount > 0) {
        betweenCount--;
        appendTokenText(tok, 'AND');
        p++;
        continue;
      }

      if (!isQualified && INDENTED_CLAUSE_KEYWORDS.has(up)) {
        if (up === 'AND' || up === 'OR') {
          if (!atLineStart) newline();
          out += indentUnit;
          out += up;
          atLineStart = false;
          lastEmitted = tok;
          p++;
          continue;
        }
        if (up === 'WHEN' || up === 'ELSE') {
          if (!atLineStart) newline();
          appendTokenText(tok, up);
          p++;
          continue;
        }
        if (up === 'THEN') {
          appendTokenText(tok, 'THEN');
          p++;
          continue;
        }
      }

      if (!isQualified && SINGLE_KEYWORDS.has(up)) {
        appendTokenText(tok, up);
      } else {
        appendTokenText(tok, tok.value);
      }
      p++;
      continue;
    }

    // Everything else (string literals, quoted identifiers, numbers, placeholders, operators, commas, dots)
    // is emitted byte-for-byte verbatim!
    appendTokenText(tok, tok.value);
    p++;
  }

  return {
    ok: true,
    formatted: out.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim(),
    error: null,
    warnings,
  };
}
