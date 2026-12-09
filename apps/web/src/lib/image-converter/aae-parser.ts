import { inflateSync, unzlibSync } from 'fflate';
import { AaeAdjustmentOperation, AaeParsedData } from './types';

const MAX_PLIST_DEPTH = 32;
const CF_EPOCH_OFFSET_MS = Date.UTC(2001, 0, 1, 0, 0, 0);

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function base64ToUint8Array(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return Uint8Array.from(Buffer.from(cleaned, 'base64'));
}

interface XmlToken {
  type: 'open' | 'close' | 'self' | 'text';
  tag?: string;
  content?: string;
}

function tokenizeXml(xml: string): XmlToken[] {
  // Strip XML declaration, DOCTYPE, and comments safely (without evaluating external entities -> XXE proof)
  const sanitized = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const tokens: XmlToken[] = [];
  let i = 0;
  while (i < sanitized.length) {
    const lt = sanitized.indexOf('<', i);
    if (lt === -1) {
      const rest = sanitized.slice(i);
      if (rest.trim()) tokens.push({ type: 'text', content: decodeXmlEntities(rest) });
      break;
    }
    if (lt > i) {
      const text = sanitized.slice(i, lt);
      if (text) tokens.push({ type: 'text', content: decodeXmlEntities(text) });
    }
    const gt = sanitized.indexOf('>', lt + 1);
    if (gt === -1) break;
    const rawTag = sanitized.slice(lt + 1, gt).trim();
    if (rawTag.startsWith('/')) {
      const tag = rawTag.slice(1).trim().split(/\s+/)[0] || '';
      tokens.push({ type: 'close', tag });
    } else if (rawTag.endsWith('/')) {
      const tag = rawTag.slice(0, -1).trim().split(/\s+/)[0] || '';
      tokens.push({ type: 'self', tag });
    } else {
      const tag = rawTag.split(/\s+/)[0] || '';
      tokens.push({ type: 'open', tag });
    }
    i = gt + 1;
  }
  return tokens;
}

function parseXmlPlistNode(tokens: XmlToken[], idxRef: { pos: number }, depth: number): unknown {
  if (depth > MAX_PLIST_DEPTH) {
    throw new Error('XML plist nesting depth exceeds security threshold');
  }

  while (idxRef.pos < tokens.length) {
    const tok = tokens[idxRef.pos]!;
    idxRef.pos++;

    if (tok.type === 'text') continue;
    if (tok.type === 'close') return undefined;

    if (tok.type === 'self') {
      if (tok.tag === 'true') return true;
      if (tok.tag === 'false') return false;
      if (tok.tag === 'dict') return {};
      if (tok.tag === 'array') return [];
      if (tok.tag === 'string' || tok.tag === 'date' || tok.tag === 'key') return '';
      if (tok.tag === 'data') return new Uint8Array(0);
      return null;
    }

    const tag = tok.tag;
    if (tag === 'plist') {
      return parseXmlPlistNode(tokens, idxRef, depth + 1);
    }

    if (tag === 'dict') {
      const obj: Record<string, unknown> = {};
      while (idxRef.pos < tokens.length) {
        const peek = tokens[idxRef.pos];
        if (!peek) break;
        if (peek.type === 'text') {
          idxRef.pos++;
          continue;
        }
        if (peek.type === 'close' && peek.tag === 'dict') {
          idxRef.pos++;
          break;
        }
        if (peek.type === 'open' && peek.tag === 'key') {
          idxRef.pos++;
          const keyText = readElementText(tokens, idxRef, 'key');
          const val = parseXmlPlistNode(tokens, idxRef, depth + 1);
          obj[keyText] = val;
        } else {
          idxRef.pos++;
        }
      }
      return obj;
    }

    if (tag === 'array') {
      const arr: unknown[] = [];
      while (idxRef.pos < tokens.length) {
        const peek = tokens[idxRef.pos];
        if (!peek) break;
        if (peek.type === 'text') {
          idxRef.pos++;
          continue;
        }
        if (peek.type === 'close' && peek.tag === 'array') {
          idxRef.pos++;
          break;
        }
        const val = parseXmlPlistNode(tokens, idxRef, depth + 1);
        if (val !== undefined) arr.push(val);
      }
      return arr;
    }

    if (tag === 'string' || tag === 'date' || tag === 'key') {
      return readElementText(tokens, idxRef, tag);
    }

    if (tag === 'integer') {
      const txt = readElementText(tokens, idxRef, 'integer').trim();
      const num = Number(txt);
      return Number.isFinite(num) ? Math.trunc(num) : 0;
    }

    if (tag === 'real') {
      const txt = readElementText(tokens, idxRef, 'real').trim();
      const num = Number(txt);
      return Number.isFinite(num) ? num : 0;
    }

    if (tag === 'data') {
      const b64 = readElementText(tokens, idxRef, 'data');
      return base64ToUint8Array(b64);
    }

    if (tag === 'true' || tag === 'false') {
      readElementText(tokens, idxRef, tag);
      return tag === 'true';
    }
  }

  return undefined;
}

function readElementText(tokens: XmlToken[], idxRef: { pos: number }, tag: string): string {
  let text = '';
  while (idxRef.pos < tokens.length) {
    const tok = tokens[idxRef.pos]!;
    idxRef.pos++;
    if (tok.type === 'close' && tok.tag === tag) {
      break;
    }
    if (tok.type === 'text' && tok.content !== undefined) {
      text += tok.content;
    }
  }
  return text;
}

/**
 * Pure TypeScript XML Property List parser safe for both browser Workers & Node without DOMParser.
 */
export function parseXmlPlist(xmlText: string): Record<string, unknown> {
  const tokens = tokenizeXml(xmlText);
  const root = parseXmlPlistNode(tokens, { pos: 0 }, 0);
  if (root && typeof root === 'object' && !Array.isArray(root)) {
    return root as Record<string, unknown>;
  }
  throw new Error('Root element of XML plist is not a <dict>');
}

function readUIntNBE(bytes: Uint8Array, offset: number, length: number): number {
  let result = 0;
  for (let i = 0; i < length; i++) {
    result = result * 256 + (bytes[offset + i] ?? 0);
  }
  return result;
}

function readSignedIntBE(bytes: Uint8Array, offset: number, length: number): number {
  if (length === 1) return (bytes[offset]! << 24) >> 24;
  if (length === 2) {
    const u = readUIntNBE(bytes, offset, 2);
    return u >= 0x8000 ? u - 0x10000 : u;
  }
  if (length === 4) {
    return (
      ((bytes[offset]! << 24) |
        (bytes[offset + 1]! << 16) |
        (bytes[offset + 2]! << 8) |
        bytes[offset + 3]!) |
      0
    );
  }
  if (length === 8) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    const big = view.getBigInt64(0, false);
    return Number(big);
  }
  return readUIntNBE(bytes, offset, length);
}

/**
 * Pure TypeScript Apple Binary Property List (bplist00 / bplist01) parser.
 */
export function parseBinaryPlist(bytes: Uint8Array): unknown {
  if (bytes.length < 40) {
    throw new Error('Binary plist too small');
  }
  const magic = String.fromCharCode(...bytes.slice(0, 6));
  if (magic !== 'bplist') {
    throw new Error('Invalid binary plist header');
  }

  const trailerOffset = bytes.length - 32;
  const offsetIntSize = bytes[trailerOffset + 6]!;
  const objectRefSize = bytes[trailerOffset + 7]!;
  const numObjects = readUIntNBE(bytes, trailerOffset + 8, 8);
  const topObject = readUIntNBE(bytes, trailerOffset + 16, 8);
  const offsetTableOffset = readUIntNBE(bytes, trailerOffset + 24, 8);

  if (
    offsetIntSize < 1 ||
    offsetIntSize > 8 ||
    objectRefSize < 1 ||
    objectRefSize > 8 ||
    numObjects <= 0 ||
    numObjects > 500000 ||
    offsetTableOffset >= trailerOffset
  ) {
    throw new Error('Invalid binary plist trailer parameters');
  }

  const readOffset = (objIdx: number): number => {
    const off = offsetTableOffset + objIdx * offsetIntSize;
    if (off + offsetIntSize > trailerOffset) {
      throw new Error('Binary plist offset out of bounds');
    }
    return readUIntNBE(bytes, off, offsetIntSize);
  };

  const readLengthInfo = (info: number, posRef: { pos: number }): number => {
    if (info !== 0x0f) return info;
    const marker = bytes[posRef.pos++]!;
    if ((marker & 0xf0) !== 0x10) throw new Error('Expected integer length after 0x0F');
    const byteLen = 1 << (marker & 0x0f);
    const val = readUIntNBE(bytes, posRef.pos, byteLen);
    posRef.pos += byteLen;
    return val;
  };

  const parseObj = (objIdx: number, depth: number, visited: Set<number>): unknown => {
    if (depth > MAX_PLIST_DEPTH) throw new Error('Binary plist depth exceeded');
    if (visited.has(objIdx)) throw new Error('Cyclic reference in binary plist');
    if (objIdx >= numObjects) throw new Error('Binary plist object index out of range');

    const offset = readOffset(objIdx);
    const marker = bytes[offset]!;
    const kind = (marker & 0xf0) >> 4;
    const info = marker & 0x0f;
    const posRef = { pos: offset + 1 };

    if (kind === 0x0) {
      if (info === 0x0) return null;
      if (info === 0x8) return false;
      if (info === 0x9) return true;
      return null;
    }

    if (kind === 0x1) {
      const byteLen = 1 << info;
      return readSignedIntBE(bytes, posRef.pos, byteLen);
    }

    if (kind === 0x2) {
      const byteLen = 1 << info;
      const view = new DataView(bytes.buffer, bytes.byteOffset + posRef.pos, byteLen);
      return byteLen === 4 ? view.getFloat32(0, false) : view.getFloat64(0, false);
    }

    if (kind === 0x3) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + posRef.pos, 8);
      const seconds = view.getFloat64(0, false);
      return new Date(CF_EPOCH_OFFSET_MS + seconds * 1000).toISOString();
    }

    if (kind === 0x4) {
      const len = readLengthInfo(info, posRef);
      return bytes.slice(posRef.pos, posRef.pos + len);
    }

    if (kind === 0x5) {
      const len = readLengthInfo(info, posRef);
      return new TextDecoder('latin1').decode(bytes.slice(posRef.pos, posRef.pos + len));
    }

    if (kind === 0x6) {
      const charCount = readLengthInfo(info, posRef);
      const byteLen = charCount * 2;
      const view = new DataView(bytes.buffer, bytes.byteOffset + posRef.pos, byteLen);
      let s = '';
      for (let i = 0; i < charCount; i++) {
        s += String.fromCharCode(view.getUint16(i * 2, false));
      }
      return s;
    }

    if (kind === 0x8) {
      const len = info + 1;
      return { CF$UID: readUIntNBE(bytes, posRef.pos, len) };
    }

    if (kind === 0xa || kind === 0xc) {
      const count = readLengthInfo(info, posRef);
      const nextVisited = new Set(visited);
      nextVisited.add(objIdx);
      const arr: unknown[] = [];
      for (let i = 0; i < count; i++) {
        const ref = readUIntNBE(bytes, posRef.pos + i * objectRefSize, objectRefSize);
        arr.push(parseObj(ref, depth + 1, nextVisited));
      }
      return arr;
    }

    if (kind === 0xd) {
      const count = readLengthInfo(info, posRef);
      const nextVisited = new Set(visited);
      nextVisited.add(objIdx);
      const dict: Record<string, unknown> = {};
      const keysStart = posRef.pos;
      const valsStart = posRef.pos + count * objectRefSize;
      for (let i = 0; i < count; i++) {
        const keyRef = readUIntNBE(bytes, keysStart + i * objectRefSize, objectRefSize);
        const valRef = readUIntNBE(bytes, valsStart + i * objectRefSize, objectRefSize);
        const key = String(parseObj(keyRef, depth + 1, nextVisited));
        dict[key] = parseObj(valRef, depth + 1, nextVisited);
      }
      return dict;
    }

    return null;
  };

  return parseObj(topObject, 0, new Set());
}

/**
 * Normalizes nested Uint8Arrays into compact metadata descriptors for readable JSON inspection.
 */
function sanitizePlistForJson(value: unknown, depth = 0): unknown {
  if (depth > 12) return '[Max Depth]';
  if (value instanceof Uint8Array) {
    return `<binary data: ${value.length} bytes>`;
  }
  if (Array.isArray(value)) {
    return value.map(item => sanitizePlistForJson(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizePlistForJson(v, depth + 1);
    }
    return out;
  }
  return value;
}

function tryDecompressAndDecodeAdjustmentData(rawData: Uint8Array): unknown {
  if (!rawData || rawData.length === 0) return null;

  const candidates: Uint8Array[] = [rawData];

  // ApplePhotos sometimes writes zlib (0x78) or raw deflate payloads
  try {
    candidates.push(unzlibSync(rawData));
  } catch {
    // not zlib
  }
  try {
    candidates.push(inflateSync(rawData));
  } catch {
    // not raw deflate
  }

  for (const buf of candidates) {
    if (buf.length >= 6 && String.fromCharCode(...buf.slice(0, 6)) === 'bplist') {
      try {
        return parseBinaryPlist(buf);
      } catch {
        // continue
      }
    }
    const textSample = new TextDecoder('utf-8', { fatal: false })
      .decode(buf.slice(0, Math.min(buf.length, 4096)))
      .trimStart();
    if (textSample.startsWith('{') || textSample.startsWith('[')) {
      try {
        const fullText = new TextDecoder('utf-8').decode(buf);
        return JSON.parse(fullText);
      } catch {
        // continue
      }
    }
    if (textSample.startsWith('<?xml') || textSample.startsWith('<plist')) {
      try {
        const fullText = new TextDecoder('utf-8').decode(buf);
        return parseXmlPlist(fullText);
      } catch {
        // continue
      }
    }
  }
  return null;
}

function classifyOperation(
  identifier: string,
  settings: Record<string, unknown>,
  formatVersion?: string,
  enabled = true
): AaeAdjustmentOperation {
  const idLower = identifier.toLowerCase();

  // Check reliably renderable operations first
  if (
    idLower.includes('crop') &&
    (typeof settings.x === 'number' ||
      typeof settings.xOrigin === 'number' ||
      typeof settings.normalizedRect === 'object')
  ) {
    return {
      identifier,
      formatVersion,
      enabled,
      settings,
      isRenderable: true,
      renderCategory: 'crop',
    };
  }

  if (
    (idLower.includes('straighten') || idLower.includes('rotation')) &&
    (typeof settings.angle === 'number' ||
      typeof settings.straightenAngle === 'number' ||
      typeof settings.radians === 'number')
  ) {
    return {
      identifier,
      formatVersion,
      enabled,
      settings,
      isRenderable: true,
      renderCategory: 'straighten',
    };
  }

  if (idLower.includes('orientation') && typeof settings.orientation === 'number') {
    return {
      identifier,
      formatVersion,
      enabled,
      settings,
      isRenderable: true,
      renderCategory: 'orientation',
    };
  }

  if (
    idLower.includes('effect') ||
    idLower.includes('filter') ||
    typeof settings.effectName === 'string'
  ) {
    const name = String(settings.effectName || identifier).toLowerCase();
    const supportedEffects = ['mono', 'noir', 'tonal', 'chrome', 'fade', 'process', 'sepia'];
    const isKnown = supportedEffects.some(e => name.includes(e));
    return {
      identifier,
      formatVersion,
      enabled,
      settings,
      isRenderable: isKnown,
      renderCategory: isKnown ? 'filter' : 'opaque',
    };
  }

  // Proprietary Apple computational photography modules cannot be faithfully reconstructed by canvas CSS
  return {
    identifier,
    formatVersion,
    enabled,
    settings,
    isRenderable: false,
    renderCategory: 'opaque',
  };
}

function extractOperationsFromDecodedPayload(payload: unknown): AaeAdjustmentOperation[] {
  const ops: AaeAdjustmentOperation[] = [];
  if (!payload || typeof payload !== 'object') return ops;

  const obj = payload as Record<string, unknown>;
  // Format 1: JSON adjustments array { adjustments: [{ identifier, enabled, formatVersion, settings }] }
  const adjList = Array.isArray(obj.adjustments)
    ? obj.adjustments
    : Array.isArray(obj.$objects)
    ? null
    : null;

  if (adjList) {
    for (const entry of adjList) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const identifier = String(item.identifier || item.adjustmentIdentifier || 'UnknownOperation');
      const enabled = item.enabled !== false;
      const formatVersion =
        item.formatVersion !== undefined ? String(item.formatVersion) : undefined;
      const settings =
        item.settings && typeof item.settings === 'object'
          ? (item.settings as Record<string, unknown>)
          : {};
      ops.push(classifyOperation(identifier, settings, formatVersion, enabled));
    }
    return ops;
  }

  // Format 2: NSKeyedArchiver / bplist string references scan
  if (Array.isArray(obj.$objects)) {
    const knownIdentifiers: string[] = [];
    for (const entry of obj.$objects) {
      if (typeof entry === 'string' && /^(Crop|SmartTone|SmartColor|WhiteBalance|Vignette|Portrait|Depth|Effect|Filter|RedEye|Sharpen|NoiseReduction|AutoEnhance|HighKeyMono|Straighten)/i.test(entry)) {
        if (!knownIdentifiers.includes(entry)) {
          knownIdentifiers.push(entry);
        }
      }
    }
    for (const id of knownIdentifiers) {
      ops.push({
        identifier: id,
        enabled: true,
        settings: {},
        isRenderable: false,
        renderCategory: 'opaque',
      });
    }
  }

  return ops;
}

/**
 * Parses an Apple AAE sidecar file (XML plist or binary plist) cleanly without crashing on malformed inputs.
 */
export async function parseAaeBuffer(bytes: Uint8Array): Promise<AaeParsedData> {
  const warnings: string[] = [];
  const unsupportedReasons: string[] = [];
  let format: AaeParsedData['format'] = 'unknown';
  let rawDict: Record<string, unknown> = {};

  if (bytes.length === 0) {
    return {
      format: 'unknown',
      rawPlist: {},
      operations: [],
      hasDecodableAdjustments: false,
      hasUnsupportedOpaqueAdjustments: true,
      unsupportedReasons: ['AAE file is empty (0 bytes).'],
      rawAdjustmentDataLength: 0,
      warnings: ['Empty AAE sidecar file.'],
    };
  }

  try {
    const head = String.fromCharCode(...bytes.slice(0, Math.min(bytes.length, 6)));
    if (head === 'bplist') {
      format = 'binary-plist';
      const parsed = parseBinaryPlist(bytes);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        rawDict = parsed as Record<string, unknown>;
      } else {
        warnings.push('Binary plist root was not a dictionary.');
      }
    } else {
      const xmlText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (xmlText.includes('<plist') || xmlText.includes('<?xml')) {
        format = 'xml-plist';
        rawDict = parseXmlPlist(xmlText);
      } else {
        throw new Error('Unrecognized AAE structure (neither XML plist nor binary plist).');
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse AAE plist';
    return {
      format: 'unknown',
      rawPlist: {},
      operations: [],
      hasDecodableAdjustments: false,
      hasUnsupportedOpaqueAdjustments: true,
      unsupportedReasons: [msg],
      rawAdjustmentDataLength: 0,
      warnings: [`Malformed AAE sidecar: ${msg}`],
    };
  }

  const adjustmentFormatIdentifier =
    typeof rawDict.adjustmentFormatIdentifier === 'string'
      ? rawDict.adjustmentFormatIdentifier
      : undefined;
  const adjustmentFormatVersion =
    rawDict.adjustmentFormatVersion !== undefined
      ? String(rawDict.adjustmentFormatVersion)
      : undefined;
  const adjustmentBaseVersion =
    typeof rawDict.adjustmentBaseVersion === 'number'
      ? rawDict.adjustmentBaseVersion
      : undefined;
  const adjustmentEditorBundleID =
    typeof rawDict.adjustmentEditorBundleID === 'string'
      ? rawDict.adjustmentEditorBundleID
      : undefined;
  const adjustmentRenderTypes =
    typeof rawDict.adjustmentRenderTypes === 'number'
      ? rawDict.adjustmentRenderTypes
      : undefined;
  const adjustmentTimestamp =
    typeof rawDict.adjustmentTimestamp === 'string'
      ? rawDict.adjustmentTimestamp
      : undefined;

  let operations: AaeAdjustmentOperation[] = [];
  let rawAdjustmentDataLength = 0;

  if (rawDict.adjustmentData instanceof Uint8Array) {
    rawAdjustmentDataLength = rawDict.adjustmentData.length;
    const decodedNested = tryDecompressAndDecodeAdjustmentData(rawDict.adjustmentData);
    if (decodedNested) {
      operations = extractOperationsFromDecodedPayload(decodedNested);
    } else if (rawAdjustmentDataLength > 0) {
      unsupportedReasons.push(
        `Nested Apple adjustmentData (${rawAdjustmentDataLength} bytes) uses proprietary compressed serialization (NSKeyedArchiver / CoreImage pipeline) that cannot be reproduced faithfully outside Apple Photos.`
      );
    }
  }

  if (adjustmentFormatIdentifier === 'com.apple.photo' && operations.length === 0 && rawAdjustmentDataLength > 0) {
    unsupportedReasons.push(
      'Apple Photos edits (e.g. Smart Tone, Brilliance, Portrait Lighting, Depth, Markup) are proprietary non-destructive recipes stored separately from the unedited HEIC/JPG original.'
    );
  }

  const opaqueOps = operations.filter(op => op.enabled && !op.isRenderable);
  if (opaqueOps.length > 0) {
    unsupportedReasons.push(
      `Opaque Apple-specific adjustments detected: ${opaqueOps.map(o => o.identifier).join(', ')}. These require Apple CoreImage to match identically.`
    );
  }

  const hasDecodableAdjustments = operations.some(op => op.enabled && op.isRenderable);
  const hasUnsupportedOpaqueAdjustments =
    unsupportedReasons.length > 0 || opaqueOps.length > 0 || (!hasDecodableAdjustments && rawAdjustmentDataLength > 0);

  return {
    format,
    adjustmentFormatIdentifier,
    adjustmentFormatVersion,
    adjustmentBaseVersion,
    adjustmentEditorBundleID,
    adjustmentRenderTypes,
    adjustmentTimestamp,
    rawPlist: sanitizePlistForJson(rawDict) as Record<string, unknown>,
    operations,
    hasDecodableAdjustments,
    hasUnsupportedOpaqueAdjustments,
    unsupportedReasons,
    rawAdjustmentDataLength,
    warnings,
  };
}
