import * as yaml from 'js-yaml';
import * as smolToml from 'smol-toml';
import {
  analyzeJsonLossless,
  explainLossyJsonBlockReason,
  extractNonWhitespaceJsonTokens,
  formatJsonLossless,
} from './lossless-json';
import {
  DEV_STUDIO_LIMITS,
  type CsvParseResult,
  type DataValidationError,
  type JsonPathNodeSummary,
  type JsonStructuralDiffEntry,
  type StructuredDataFormat,
} from './types';

export {
  analyzeJsonLossless,
  explainLossyJsonBlockReason,
  extractNonWhitespaceJsonTokens,
  formatJsonLossless,
};

function assertBoundedInput(text: string): void {
  if (text.length > DEV_STUDIO_LIMITS.maxDataInputChars) {
    throw new Error(
      `Input exceeds bounded size limit (${DEV_STUDIO_LIMITS.maxDataInputChars.toLocaleString()} characters). Split the file or trim unused sections.`
    );
  }
}

export function extractJsonErrorDetails(raw: string, err: unknown): DataValidationError {
  const message = err instanceof Error ? err.message : String(err);
  const posMatch = message.match(/position\s+(\d+)/i);
  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return {
      message,
      line: Number(lineColMatch[1]),
      column: Number(lineColMatch[2]),
    };
  }
  if (posMatch) {
    const offset = Number(posMatch[1]);
    const prefix = raw.slice(0, Math.min(offset, raw.length));
    const lines = prefix.split(/\r?\n/);
    return {
      message,
      offset,
      line: lines.length,
      column: (lines[lines.length - 1]?.length ?? 0) + 1,
    };
  }
  return { message };
}

export function parseJsonSafe(raw: string): {
  ok: boolean;
  value?: unknown;
  error?: DataValidationError;
} {
  try {
    assertBoundedInput(raw);
    if (!raw.trim()) {
      return { ok: false, error: { message: 'JSON input is empty.' } };
    }
    const value = JSON.parse(raw);
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: extractJsonErrorDetails(raw, err) };
  }
}

export function formatJsonText(raw: string, indent: 2 | 4 | 'minify' = 2): string {
  assertBoundedInput(raw);
  const res = formatJsonLossless(raw, indent);
  if (!res.ok) {
    throw new Error(res.error?.message || 'Invalid JSON');
  }
  return res.formatted;
}

export function inspectJsonPaths(
  value: unknown,
  searchQuery = '',
  maxNodes = DEV_STUDIO_LIMITS.maxTreeNodesRendered
): { nodes: JsonPathNodeSummary[]; truncated: boolean } {
  const nodes: JsonPathNodeSummary[] = [];
  const q = searchQuery.trim().toLowerCase();
  let truncated = false;

  const visit = (cur: unknown, path: string, key: string, depth: number) => {
    if (nodes.length >= maxNodes) {
      truncated = true;
      return;
    }

    let type: JsonPathNodeSummary['type'] = 'null';
    let preview = 'null';
    let childCount: number | undefined;

    if (cur === null) {
      type = 'null';
      preview = 'null';
    } else if (Array.isArray(cur)) {
      type = 'array';
      childCount = cur.length;
      preview = `Array(${cur.length})`;
    } else if (typeof cur === 'object') {
      type = 'object';
      const keys = Object.keys(cur as Record<string, unknown>);
      childCount = keys.length;
      preview = `Object{${keys.length}}`;
    } else if (typeof cur === 'string') {
      type = 'string';
      preview = cur.length > 90 ? `"${cur.slice(0, 90)}..."` : JSON.stringify(cur);
    } else if (typeof cur === 'number') {
      type = 'number';
      preview = String(cur);
    } else if (typeof cur === 'boolean') {
      type = 'boolean';
      preview = cur ? 'true' : 'false';
    }

    const matches =
      !q ||
      path.toLowerCase().includes(q) ||
      key.toLowerCase().includes(q) ||
      preview.toLowerCase().includes(q);

    if (matches) {
      nodes.push({ path, key, type, preview, depth, childCount });
    }

    if (Array.isArray(cur)) {
      for (let i = 0; i < cur.length; i++) {
        if (nodes.length >= maxNodes) {
          truncated = true;
          return;
        }
        visit(cur[i], `${path}[${i}]`, `[${i}]`, depth + 1);
      }
    } else if (cur !== null && typeof cur === 'object') {
      for (const [k, v] of Object.entries(cur as Record<string, unknown>)) {
        if (nodes.length >= maxNodes) {
          truncated = true;
          return;
        }
        const safePath = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k)
          ? `${path}.${k}`
          : `${path}[${JSON.stringify(k)}]`;
        visit(v, safePath, k, depth + 1);
      }
    }
  };

  visit(value, '$', '$', 0);
  return { nodes, truncated };
}

export function compareJsonStructures(
  left: unknown,
  right: unknown,
  path = '$',
  out: JsonStructuralDiffEntry[] = [],
  limit = 1000
): { entries: JsonStructuralDiffEntry[]; truncated: boolean } {
  if (out.length >= limit) return { entries: out, truncated: true };

  if (Object.is(left, right)) {
    return { entries: out, truncated: false };
  }

  const leftKind = left === null ? 'null' : Array.isArray(left) ? 'array' : typeof left;
  const rightKind = right === null ? 'null' : Array.isArray(right) ? 'array' : typeof right;

  if (leftKind !== rightKind) {
    out.push({ path, kind: 'type-changed', leftValue: left, rightValue: right });
    return { entries: out, truncated: out.length >= limit };
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    const maxLen = Math.max(left.length, right.length);
    for (let i = 0; i < maxLen; i++) {
      if (out.length >= limit) return { entries: out, truncated: true };
      const childPath = `${path}[${i}]`;
      if (i >= left.length) {
        out.push({ path: childPath, kind: 'added', rightValue: right[i] });
      } else if (i >= right.length) {
        out.push({ path: childPath, kind: 'removed', leftValue: left[i] });
      } else {
        compareJsonStructures(left[i], right[i], childPath, out, limit);
      }
    }
    return { entries: out, truncated: out.length >= limit };
  }

  if (
    left !== null &&
    right !== null &&
    typeof left === 'object' &&
    typeof right === 'object'
  ) {
    const lObj = left as Record<string, unknown>;
    const rObj = right as Record<string, unknown>;
    const keys = new Set([...Object.keys(lObj), ...Object.keys(rObj)]);
    for (const k of keys) {
      if (out.length >= limit) return { entries: out, truncated: true };
      const childPath = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k)
        ? `${path}.${k}`
        : `${path}[${JSON.stringify(k)}]`;
      const hasL = Object.prototype.hasOwnProperty.call(lObj, k);
      const hasR = Object.prototype.hasOwnProperty.call(rObj, k);
      if (!hasL && hasR) {
        out.push({ path: childPath, kind: 'added', rightValue: rObj[k] });
      } else if (hasL && !hasR) {
        out.push({ path: childPath, kind: 'removed', leftValue: lObj[k] });
      } else {
        compareJsonStructures(lObj[k], rObj[k], childPath, out, limit);
      }
    }
    return { entries: out, truncated: out.length >= limit };
  }

  out.push({ path, kind: 'changed', leftValue: left, rightValue: right });
  return { entries: out, truncated: out.length >= limit };
}

/**
 * Protects spreadsheet exports (Excel / Google Sheets / Calc) against formula injection
 * by neutering leading '=', '+', '-', '@', tab, or CR triggers.
 */
export function neutralizeCsvFormula(cell: string): string {
  if (/^[=+\-@\t\r]/.test(cell)) {
    return `'${cell}`;
  }
  return cell;
}

export function detectCsvDelimiter(sample: string): ',' | ';' | '\t' | '|' {
  const candidates: Array<',' | ';' | '\t' | '|'> = [',', ';', '\t', '|'];
  const firstLines = sample.split(/\r?\n/).slice(0, 5).filter(Boolean);
  if (firstLines.length === 0) return ',';

  let best: ',' | ';' | '\t' | '|' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = firstLines.map(line => line.split(delim).length);
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    const consistency = min === max && min > 1 ? min * 3 : counts.reduce((a, b) => a + b, 0);
    if (min > 1 && consistency > bestScore) {
      bestScore = consistency;
      best = delim;
    }
  }
  return best;
}

export function parseCsvText(
  raw: string,
  explicitDelimiter?: ',' | ';' | '\t' | '|',
  maxPreviewRows: number = DEV_STUDIO_LIMITS.maxCsvPreviewRows
): CsvParseResult {
  assertBoundedInput(raw);
  const normalized = raw.replace(/^\uFEFF/, '');
  const delimiter = explicitDelimiter ?? detectCsvDelimiter(normalized);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1]?.length === 1 && rows[rows.length - 1]?.[0] === '') {
    rows.pop();
  }

  if (rows.length === 0) {
    return { delimiter, headers: [], rows: [], totalRows: 0, truncatedPreview: false };
  }

  const headers = (rows[0] ?? []).map((h, idx) => h.trim() || `column_${idx + 1}`);
  const dataRows = rows.slice(1);
  return {
    delimiter,
    headers,
    rows: dataRows.slice(0, maxPreviewRows),
    totalRows: dataRows.length,
    truncatedPreview: dataRows.length > maxPreviewRows,
  };
}

export function csvToJsonObjects(
  raw: string,
  options?: {
    delimiter?: ',' | ';' | '\t' | '|';
    selectedColumns?: string[];
  }
): Array<Record<string, string>> {
  const parsed = parseCsvText(raw, options?.delimiter, Number.MAX_SAFE_INTEGER);
  const selectedSet =
    options?.selectedColumns && options.selectedColumns.length > 0
      ? new Set(options.selectedColumns)
      : null;

  return parsed.rows.map(cells => {
    const obj: Record<string, string> = {};
    parsed.headers.forEach((header, idx) => {
      if (selectedSet && !selectedSet.has(header)) return;
      obj[header] = cells[idx] ?? '';
    });
    return obj;
  });
}

function escapeCsvCell(value: string, protectFormulas: boolean): string {
  const safe = protectFormulas ? neutralizeCsvFormula(value) : value;
  if (/[",\r\n;\t|]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function jsonToCsv(
  input: unknown,
  options?: {
    delimiter?: ',' | ';' | '\t' | '|';
    protectFormulaInjection?: boolean;
    selectedColumns?: string[];
  }
): string {
  const delimiter = options?.delimiter ?? ',';
  const protect = options?.protectFormulaInjection ?? true;
  const rows: Array<Record<string, unknown>> = Array.isArray(input)
    ? input.map(item =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : { value: item }
      )
    : input !== null && typeof input === 'object'
    ? [input as Record<string, unknown>]
    : [{ value: input }];

  if (rows.length === 0) return '';

  const discoveredHeaders = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) discoveredHeaders.add(k);
  }

  const headers =
    options?.selectedColumns && options.selectedColumns.length > 0
      ? options.selectedColumns.filter(h => discoveredHeaders.has(h))
      : Array.from(discoveredHeaders);

  const lines: string[] = [headers.map(h => escapeCsvCell(h, protect)).join(delimiter)];

  for (const row of rows) {
    const cells = headers.map(h => {
      const val = row[h];
      if (val === undefined || val === null) return '';
      if (typeof val === 'object') return escapeCsvCell(JSON.stringify(val), protect);
      return escapeCsvCell(String(val), protect);
    });
    lines.push(cells.join(delimiter));
  }

  return lines.join('\n');
}

export function yamlToJson(raw: string): unknown {
  assertBoundedInput(raw);
  // Strict CORE_SCHEMA disables custom JS constructors / unsafe YAML object deserialization.
  return yaml.load(raw, { schema: yaml.CORE_SCHEMA });
}

export function jsonToYaml(value: unknown, indent = 2): string {
  return yaml.dump(value, {
    schema: yaml.CORE_SCHEMA,
    indent,
    noRefs: true,
    lineWidth: 100,
  });
}

export function tomlToJson(raw: string): unknown {
  assertBoundedInput(raw);
  return smolToml.parse(raw);
}

export function jsonToToml(value: unknown): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('TOML documents require a top-level JSON object (table).');
  }
  return smolToml.stringify(value as Record<string, unknown>);
}

const VOID_OR_UNCLOSED_XML_RE = /<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;

export function validateAndFormatXml(
  raw: string,
  indentSize = 2
): { formatted: string; rootTag: string; nodeCount: number } {
  assertBoundedInput(raw);
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('XML input is empty.');
  }
  if (VOID_OR_UNCLOSED_XML_RE.test(trimmed)) {
    throw new Error(
      'XML <!DOCTYPE> / <!ENTITY> declarations are blocked to prevent XML External Entity (XXE) and entity expansion attacks.'
    );
  }

  // Strip optional UTF-8 BOM and XML prolog before structural tokenizer
  let body = trimmed.replace(/^\uFEFF/, '');
  let prolog = '';
  const prologMatch = body.match(/^<\?xml\b[^>]*\?>\s*/i);
  if (prologMatch) {
    prolog = prologMatch[0].trim();
    body = body.slice(prologMatch[0].length);
  }

  // Strict tag stack validator & formatter (no external resolution, pure tokenizer)
  const tokenRe = /(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[A-Za-z_][\w:.-]*(?:\s+[^<>]*?)?\/?>|[^<]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const stack: string[] = [];
  const lines: string[] = prolog ? [prolog] : [];
  let rootTag = '';
  let closedRoot = false;
  let nodeCount = 0;

  while ((match = tokenRe.exec(body)) !== null) {
    if (match.index !== lastIndex) {
      const badSlice = body.slice(lastIndex, lastIndex + 24);
      const lineNum = raw.slice(0, lastIndex).split(/\r?\n/).length;
      throw new Error(`Malformed XML syntax near "${badSlice}" (line ${lineNum}).`);
    }
    lastIndex = tokenRe.lastIndex;
    const token = match[0];

    if (token.startsWith('<!--') || token.startsWith('<![CDATA[')) {
      lines.push(`${' '.repeat(stack.length * indentSize)}${token}`);
      continue;
    }

    if (token.startsWith('</')) {
      const tagName = token.slice(2, -1).trim();
      const expected = stack.pop();
      if (expected !== tagName) {
        const lineNum = body.slice(0, match.index).split(/\r?\n/).length;
        throw new Error(
          `Mismatched closing tag </${tagName}> at line ${lineNum}; expected ${expected ? `</${expected}>` : 'no open tag'}.`
        );
      }
      if (stack.length === 0) closedRoot = true;
      lines.push(`${' '.repeat(stack.length * indentSize)}</${tagName}>`);
      continue;
    }

    if (token.startsWith('<')) {
      if (closedRoot) {
        throw new Error('XML document contains multiple root elements.');
      }
      const selfClosing = token.endsWith('/>');
      const inner = token.slice(1, selfClosing ? -2 : -1).trim();
      const spaceIdx = inner.search(/\s/);
      const tagName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
      if (!rootTag) rootTag = tagName;
      nodeCount += 1;
      lines.push(`${' '.repeat(stack.length * indentSize)}<${inner}${selfClosing ? ' />' : '>'}`);
      if (!selfClosing) {
        stack.push(tagName);
      } else if (stack.length === 0) {
        closedRoot = true;
      }
      continue;
    }

    const text = token.trim();
    if (text) {
      if (stack.length === 0) {
        throw new Error(`Unexpected text outside root XML element: "${text.slice(0, 32)}"`);
      }
      // Collapse simple inline <tag>text</tag> on one line
      const prevLine = lines[lines.length - 1];
      if (prevLine && !prevLine.endsWith('/>') && !prevLine.startsWith('<!--')) {
        lines[lines.length - 1] = `${prevLine}${text}`;
      } else {
        lines.push(`${' '.repeat(stack.length * indentSize)}${text}`);
      }
    }
  }

  if (lastIndex !== body.length) {
    throw new Error(`Unclosed or malformed XML tag near "${body.slice(lastIndex, lastIndex + 30)}".`);
  }
  if (stack.length > 0) {
    throw new Error(`Unclosed XML tag(s): ${stack.map(t => `<${t}>`).join(', ')}.`);
  }
  if (!rootTag) {
    throw new Error('XML input contains no root element.');
  }

  // Merge single-line leaf pairs cleanly (`<id>\n1` -> previously handled, now stitch `</id>`)
  const compacted: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i] ?? '';
    const next = lines[i + 1];
    const openMatch = cur.match(/^(\s*)<([A-Za-z_][\w:.-]*)(?:[^>]*)>([^<]+)$/);
    if (openMatch && next?.trim() === `</${openMatch[2]}>`) {
      compacted.push(`${cur}</${openMatch[2]}>`);
      i += 1;
    } else {
      compacted.push(cur);
    }
  }

  return {
    formatted: compacted.join('\n'),
    rootTag,
    nodeCount,
  };
}

function toPascalCase(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9]+/g, ' ').trim();
  if (!cleaned) return 'GeneratedItem';
  const pascal = cleaned
    .split(/\s+/)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return /^[0-9]/.test(pascal) ? `N${pascal}` : pascal;
}

export function jsonToTypeScriptInterfaces(value: unknown, rootName = 'RootPayload'): string {
  const declarations: string[] = [];
  const generatedSignatures = new Map<string, string>();

  const inferType = (val: unknown, suggestedName: string): string => {
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (val.length === 0) return 'unknown[]';
      const objectItems = val.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === 'object' && !Array.isArray(item)
      );
      if (objectItems.length === val.length) {
        const mergedKeys = new Set<string>();
        for (const item of objectItems) {
          for (const k of Object.keys(item)) mergedKeys.add(k);
        }
        const mergedSample: Record<string, { values: unknown[]; presentCount: number }> = {};
        for (const k of mergedKeys) {
          mergedSample[k] = { values: [], presentCount: 0 };
        }
        for (const item of objectItems) {
          for (const k of mergedKeys) {
            if (Object.prototype.hasOwnProperty.call(item, k)) {
              mergedSample[k]!.values.push(item[k]);
              mergedSample[k]!.presentCount += 1;
            }
          }
        }
        const ifaceName = emitObjectInterface(
          suggestedName.endsWith('Item') ? suggestedName : `${suggestedName}Item`,
          Object.fromEntries(
            Object.entries(mergedSample).map(([k, info]) => {
              const memberTypes = Array.from(
                new Set(info.values.map(v => inferType(v, toPascalCase(`${suggestedName}_${k}`))))
              );
              return [
                k,
                {
                  typeStr: memberTypes.join(' | ') || 'unknown',
                  optional: info.presentCount < objectItems.length,
                },
              ];
            })
          )
        );
        return `${ifaceName}[]`;
      }
      const elementTypes = Array.from(
        new Set(val.map(v => inferType(v, `${suggestedName}Item`)))
      );
      return elementTypes.length === 1 ? `${elementTypes[0]}[]` : `Array<${elementTypes.join(' | ')}>`;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const fields: Record<string, { typeStr: string; optional: boolean }> = {};
      for (const [k, v] of Object.entries(obj)) {
        fields[k] = {
          typeStr: inferType(v, toPascalCase(`${suggestedName}_${k}`)),
          optional: false,
        };
      }
      return emitObjectInterface(toPascalCase(suggestedName), fields);
    }
    if (typeof val === 'string') return 'string';
    if (typeof val === 'number') return 'number';
    if (typeof val === 'boolean') return 'boolean';
    return 'unknown';
  };

  const emitObjectInterface = (
    name: string,
    fields: Record<string, { typeStr: string; optional: boolean }>
  ): string => {
    const entries = Object.entries(fields);
    if (entries.length === 0) return 'Record<string, unknown>';
    const sig = entries
      .map(([k, f]) => `${k}${f.optional ? '?' : ''}:${f.typeStr}`)
      .sort()
      .join(';');
    const existing = generatedSignatures.get(sig);
    if (existing) return existing;

    let candidate = toPascalCase(name);
    let suffix = 2;
    while (Array.from(generatedSignatures.values()).includes(candidate)) {
      candidate = `${toPascalCase(name)}${suffix}`;
      suffix += 1;
    }
    generatedSignatures.set(sig, candidate);

    const body = entries
      .map(([k, f]) => {
        const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `  ${safeKey}${f.optional ? '?' : ''}: ${f.typeStr};`;
      })
      .join('\n');
    declarations.push(`export interface ${candidate} {\n${body}\n}`);
    return candidate;
  };

  const rootType = inferType(value, rootName);
  if (!declarations.some(d => d.startsWith(`export interface ${rootType} `))) {
    declarations.push(`export type ${toPascalCase(rootName)} = ${rootType};`);
  }
  return declarations.join('\n\n');
}

export function convertStructuredData(
  input: string,
  from: StructuredDataFormat,
  to: StructuredDataFormat,
  options?: {
    csvDelimiter?: ',' | ';' | '\t' | '|';
    protectCsvFormulaInjection?: boolean;
    selectedCsvColumns?: string[];
  }
): string {
  assertBoundedInput(input);
  let intermediate: unknown;

  switch (from) {
    case 'json': {
      if (to === 'json') {
        return formatJsonText(input, 2);
      }
      const lossyReason = explainLossyJsonBlockReason(input);
      if (lossyReason) {
        throw new Error(lossyReason);
      }
      const parsed = parseJsonSafe(input);
      if (!parsed.ok) throw new Error(parsed.error?.message || 'Invalid JSON');
      intermediate = parsed.value;
      break;
    }
    case 'yaml':
      intermediate = yamlToJson(input);
      break;
    case 'toml':
      intermediate = tomlToJson(input);
      break;
    case 'csv':
      intermediate = csvToJsonObjects(input, {
        delimiter: options?.csvDelimiter,
        selectedColumns: options?.selectedCsvColumns,
      });
      break;
    case 'xml': {
      const checked = validateAndFormatXml(input);
      if (to === 'xml') return checked.formatted;
      throw new Error(
        'XML output validation/formatting is supported cleanly; convert JSON/YAML/TOML/CSV interchangeably.'
      );
    }
  }

  switch (to) {
    case 'json':
      return JSON.stringify(intermediate, null, 2);
    case 'yaml':
      return jsonToYaml(intermediate);
    case 'toml':
      return jsonToToml(intermediate);
    case 'csv':
      return jsonToCsv(intermediate, {
        delimiter: options?.csvDelimiter,
        protectFormulaInjection: options?.protectCsvFormulaInjection ?? true,
        selectedColumns: options?.selectedCsvColumns,
      });
    case 'xml':
      throw new Error('XML target formatting expects XML input.');
  }
}
