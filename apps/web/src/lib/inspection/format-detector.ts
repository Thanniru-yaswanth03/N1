import type { DetectionConfidence, DetectedFormatCategory, FormatDetectionResult } from './types';

export const HEADER_SLICE_BYTES = 64 * 1024;

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

function bytesToAscii(bytes: Uint8Array, start = 0, len = bytes.length): string {
  const end = Math.min(bytes.length, start + len);
  let out = '';
  for (let i = start; i < end; i++) {
    const b = bytes[i] ?? 0;
    out += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  return out;
}

function toSignatureHex(bytes: Uint8Array): string {
  return Array.from(bytes.slice(0, 16))
    .map(b => b.toString(16).padStart(2, '0'))
    .join(' ')
    .toUpperCase();
}

function startsWithBytes(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function isProbablyUtfText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  // Reject explicit NUL bytes unless UTF-16 BOM present
  if (startsWithBytes(bytes, [0xff, 0xfe]) || startsWithBytes(bytes, [0xfe, 0xff])) {
    return true;
  }
  let printable = 0;
  let nulCount = 0;
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i] ?? 0;
    if (b === 0) nulCount += 1;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126) || b >= 128) {
      printable += 1;
    }
  }
  if (nulCount > 0) return false;
  return printable / sampleLen >= 0.9;
}

function looksLikeCsv(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (lines.length < 2) return false;
  for (const delim of [',', ';', '\t']) {
    const counts = lines.map(l => l.split(delim).length);
    if ((counts[0] ?? 0) >= 2 && counts.every(c => c === counts[0])) {
      return true;
    }
  }
  return false;
}

function inspectOoxmlInsideZip(headerBytes: Uint8Array): 'docx' | 'xlsx' | 'pptx' | null {
  const ascii = bytesToAscii(headerBytes, 0, headerBytes.length);
  if (ascii.includes('word/')) return 'docx';
  if (ascii.includes('xl/')) return 'xlsx';
  if (ascii.includes('ppt/')) return 'pptx';
  return null;
}

const BINARY_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff',
  'heic', 'heif', 'avif', 'ico', 'pdf', 'zip', 'gz', 'tgz',
  'tar', '7z', 'rar', 'mp3', 'wav', 'flac', 'ogg', 'mp4',
  'm4a', 'mov', 'webm', 'mkv', 'docx', 'xlsx', 'pptx',
]);

function checkExtensionMismatch(ext: string, formatId: string): boolean {
  if (!ext || formatId === 'unknown') return false;
  const map: Record<string, string[]> = {
    jpeg: ['jpg', 'jpeg', 'jpe'],
    png: ['png'],
    webp: ['webp'],
    gif: ['gif'],
    bmp: ['bmp'],
    tiff: ['tif', 'tiff'],
    heic: ['heic', 'heif', 'hif'],
    avif: ['avif'],
    ico: ['ico'],
    svg: ['svg'],
    pdf: ['pdf'],
    aae: ['aae'],
    docx: ['docx'],
    xlsx: ['xlsx'],
    pptx: ['pptx'],
    zip: ['zip', 'docx', 'xlsx', 'pptx'],
    gzip: ['gz', 'tgz'],
    tar: ['tar'],
    '7z': ['7z'],
    rar: ['rar'],
    mp3: ['mp3'],
    wav: ['wav'],
    flac: ['flac'],
    ogg: ['ogg', 'oga', 'ogv'],
    mp4: ['mp4', 'm4a', 'm4v'],
    mov: ['mov'],
    webm: ['webm', 'mkv'],
    html: ['html', 'htm'],
    xml: ['xml', 'svg', 'aae'],
    json: ['json', 'geojson'],
    csv: ['csv', 'tsv'],
    markdown: ['md', 'markdown', 'txt'],
    text: ['txt', 'log', 'md', 'csv', 'json', 'xml', 'html', 'aae'],
  };
  const allowedExts = map[formatId];
  if (!allowedExts) return false;
  if (BINARY_EXTENSIONS.has(ext) && !allowedExts.includes(ext)) {
    return true;
  }
  // E.g. extension claims .json/.xml/.svg but signature is binary PDF/image/archive
  if (
    ['svg', 'json', 'xml', 'html', 'md', 'txt', 'csv'].includes(ext) &&
    ['jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'heic', 'avif', 'pdf', 'zip', 'mp3', 'mp4', 'mov', 'webm', 'wav', 'flac'].includes(formatId)
  ) {
    return true;
  }
  return false;
}

export async function detectFileSignature(file: Pick<File, 'name' | 'size' | 'type' | 'slice'>): Promise<FormatDetectionResult> {
  const ext = getExtension(file.name);
  const declaredMime = file.type || 'application/octet-stream';
  const warnings: string[] = [];

  if (file.size === 0) {
    return {
      formatId: 'unknown',
      formatLabel: 'Empty File (0 bytes)',
      category: 'unknown',
      declaredExtension: ext,
      declaredMime,
      detectedMime: 'application/octet-stream',
      confidence: BINARY_EXTENSIONS.has(ext) ? 'malformed' : 'unknown',
      signatureHex: '',
      isMismatch: false,
      isMalformed: BINARY_EXTENSIONS.has(ext),
      warnings: ['File contains zero bytes; binary format headers could not be verified.'],
    };
  }

  const sliceLen = Math.min(file.size, HEADER_SLICE_BYTES);
  const bytes = new Uint8Array(await file.slice(0, sliceLen).arrayBuffer());
  const sigHex = toSignatureHex(bytes);

  let formatId = 'unknown';
  let formatLabel = 'Unknown Binary';
  let category: DetectedFormatCategory = 'unknown';
  let detectedMime = 'application/octet-stream';
  let confidence: DetectionConfidence = 'unknown';
  let containerNote: string | undefined;

  // ── Images ──
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    formatId = 'jpeg';
    formatLabel = 'JPEG Image';
    category = 'image';
    detectedMime = 'image/jpeg';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    formatId = 'png';
    formatLabel = 'PNG Image';
    category = 'image';
    detectedMime = 'image/png';
    confidence = 'verified-signature';
  } else if (
    bytes.length >= 12 &&
    bytesToAscii(bytes, 0, 4) === 'RIFF' &&
    bytesToAscii(bytes, 8, 4) === 'WEBP'
  ) {
    formatId = 'webp';
    formatLabel = 'WebP Image';
    category = 'image';
    detectedMime = 'image/webp';
    confidence = 'verified-signature';
  } else if (bytesToAscii(bytes, 0, 6) === 'GIF87a' || bytesToAscii(bytes, 0, 6) === 'GIF89a') {
    formatId = 'gif';
    formatLabel = 'GIF Image';
    category = 'image';
    detectedMime = 'image/gif';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x42, 0x4d])) {
    formatId = 'bmp';
    formatLabel = 'BMP Bitmap';
    category = 'image';
    detectedMime = 'image/bmp';
    confidence = 'verified-signature';
  } else if (
    startsWithBytes(bytes, [0x49, 0x49, 0x2a, 0x00]) ||
    startsWithBytes(bytes, [0x4d, 0x4d, 0x00, 0x2a])
  ) {
    formatId = 'tiff';
    formatLabel = 'TIFF Image';
    category = 'image';
    detectedMime = 'image/tiff';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x00, 0x00, 0x01, 0x00]) || startsWithBytes(bytes, [0x00, 0x00, 0x02, 0x00])) {
    formatId = 'ico';
    formatLabel = 'ICO / CUR Icon';
    category = 'image';
    detectedMime = 'image/x-icon';
    confidence = 'verified-signature';
  } else if (bytes.length >= 12 && bytesToAscii(bytes, 4, 4) === 'ftyp') {
    const brand = bytesToAscii(bytes, 8, 4).trim();
    const compatTail = bytesToAscii(bytes, 12, Math.min(32, bytes.length - 12));
    if (brand === 'avif' || brand === 'avis') {
      formatId = 'avif';
      formatLabel = 'AVIF Image';
      category = 'image';
      detectedMime = 'image/avif';
      confidence = 'verified-signature';
    } else if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      formatId = 'heic';
      formatLabel = brand.startsWith('mif') || brand.startsWith('msf') ? 'HEIF Image' : 'HEIC Image';
      category = 'image';
      detectedMime = 'image/heic';
      confidence = 'verified-signature';
    } else if (brand === 'qt') {
      formatId = 'mov';
      formatLabel = 'QuickTime Video (MOV)';
      category = 'video';
      detectedMime = 'video/quicktime';
      confidence = 'verified-signature';
      containerNote = 'ISO BMFF QuickTime container verified; internal codecs require media metadata probe.';
    } else if (['isom', 'iso2', 'mp41', 'mp42', 'M4V', 'M4A', 'avc1'].includes(brand) || compatTail.includes('mp4')) {
      const isAudioOnly = brand === 'M4A' || ext === 'm4a';
      formatId = 'mp4';
      formatLabel = isAudioOnly ? 'MPEG-4 Audio (M4A)' : 'MPEG-4 Video (MP4)';
      category = isAudioOnly ? 'audio' : 'video';
      detectedMime = isAudioOnly ? 'audio/mp4' : 'video/mp4';
      confidence = 'verified-signature';
      containerNote = 'ISO BMFF MP4 container verified; container detection does not establish exact internal video/audio codec support.';
    } else {
      formatId = 'mp4';
      formatLabel = `ISO BMFF Media (${brand || 'ftyp'})`;
      category = 'video';
      detectedMime = 'application/mp4';
      confidence = 'probable-format';
      containerNote = `ISO Base Media brand "${brand}" detected.`;
    }
  }
  // ── Documents & Archives ──
  else if (bytesToAscii(bytes, 0, 5) === '%PDF-') {
    formatId = 'pdf';
    formatLabel = 'PDF Document';
    category = 'document';
    detectedMime = 'application/pdf';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x62, 0x70, 0x6c, 0x69, 0x73, 0x74, 0x30, 0x30])) {
    // Binary plist: check Apple AAE adjustment signature keys cleanly
    const ascii = bytesToAscii(bytes, 0, bytes.length);
    if (ext === 'aae' || ascii.includes('adjustmentData') || ascii.includes('adjustmentFormatIdentifier')) {
      formatId = 'aae';
      formatLabel = 'Apple AAE Sidecar (Binary Plist)';
      category = 'data';
      detectedMime = 'application/x-apple-aae';
      confidence = 'verified-signature';
    } else {
      formatId = 'binary-plist';
      formatLabel = 'Apple Binary Property List';
      category = 'data';
      detectedMime = 'application/x-plist';
      confidence = 'verified-signature';
    }
  } else if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    const ooxml = inspectOoxmlInsideZip(bytes);
    if (ooxml === 'docx' && ext === 'docx') {
      formatId = 'docx';
      formatLabel = 'Word Document (DOCX)';
      category = 'document';
      detectedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      confidence = 'verified-signature';
      containerNote = 'Office Open XML ZIP container inspected without active macro execution.';
    } else if (ooxml === 'xlsx' && ext === 'xlsx') {
      formatId = 'xlsx';
      formatLabel = 'Excel Workbook (XLSX)';
      category = 'document';
      detectedMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      confidence = 'verified-signature';
      containerNote = 'Office Open XML ZIP container inspected without active macro execution.';
    } else if (ooxml === 'pptx' && ext === 'pptx') {
      formatId = 'pptx';
      formatLabel = 'PowerPoint Deck (PPTX)';
      category = 'document';
      detectedMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      confidence = 'verified-signature';
      containerNote = 'Office Open XML ZIP container inspected without active macro execution.';
    } else {
      formatId = ooxml ?? 'zip';
      formatLabel = ooxml ? `Office Open XML Container (${ooxml.toUpperCase()})` : 'ZIP Archive';
      category = ooxml ? 'document' : 'archive';
      detectedMime = 'application/zip';
      confidence = 'verified-signature';
    }
  } else if (startsWithBytes(bytes, [0x1f, 0x8b, 0x08])) {
    formatId = 'gzip';
    formatLabel = 'GZIP Compressed Archive';
    category = 'archive';
    detectedMime = 'application/gzip';
    confidence = 'verified-signature';
  } else if (bytes.length >= 265 && bytesToAscii(bytes, 257, 5) === 'ustar') {
    formatId = 'tar';
    formatLabel = 'POSIX TAR Archive';
    category = 'archive';
    detectedMime = 'application/x-tar';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    formatId = '7z';
    formatLabel = '7-Zip Archive';
    category = 'archive';
    detectedMime = 'application/x-7z-compressed';
    confidence = 'verified-signature';
  } else if (startsWithBytes(bytes, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) {
    formatId = 'rar';
    formatLabel = 'RAR Archive';
    category = 'archive';
    detectedMime = 'application/vnd.rar';
    confidence = 'verified-signature';
  }
  // ── Audio & Video containers ──
  else if (
    bytes.length >= 12 &&
    bytesToAscii(bytes, 0, 4) === 'RIFF' &&
    bytesToAscii(bytes, 8, 4) === 'WAVE'
  ) {
    formatId = 'wav';
    formatLabel = 'WAV Audio';
    category = 'audio';
    detectedMime = 'audio/wav';
    confidence = 'verified-signature';
  } else if (bytesToAscii(bytes, 0, 4) === 'fLaC') {
    formatId = 'flac';
    formatLabel = 'FLAC Lossless Audio';
    category = 'audio';
    detectedMime = 'audio/flac';
    confidence = 'verified-signature';
  } else if (bytesToAscii(bytes, 0, 4) === 'OggS') {
    formatId = 'ogg';
    formatLabel = 'OGG Container';
    category = 'audio';
    detectedMime = 'audio/ogg';
    confidence = 'verified-signature';
    containerNote = 'OGG framing detected (Vorbis, Opus, or Theora internal stream varies).';
  } else if (
    bytesToAscii(bytes, 0, 3) === 'ID3' ||
    (bytes.length >= 2 && bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
  ) {
    formatId = 'mp3';
    formatLabel = 'MP3 Audio';
    category = 'audio';
    detectedMime = 'audio/mpeg';
    confidence = bytesToAscii(bytes, 0, 3) === 'ID3' ? 'verified-signature' : 'probable-format';
  } else if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    const ascii = bytesToAscii(bytes, 0, Math.min(bytes.length, 4096)).toLowerCase();
    const isWebm = ascii.includes('webm');
    formatId = 'webm';
    formatLabel = isWebm ? 'WebM Video Container' : 'Matroska (MKV) Container';
    category = 'video';
    detectedMime = isWebm ? 'video/webm' : 'video/x-matroska';
    confidence = 'verified-signature';
    containerNote = 'EBML container verified; exact internal VP8/VP9/AV1/Opus codec capability depends on browser support.';
  }
  // ── Safe Text / Markup / Structured Data Inspection ──
  else if (isProbablyUtfText(bytes)) {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const trimmed = decoded.replace(/^\uFEFF/, '').trimStart();
    const lowerHead = trimmed.slice(0, 600).toLowerCase();

    if (lowerHead.startsWith('<svg') || (lowerHead.startsWith('<?xml') && lowerHead.includes('<svg'))) {
      formatId = 'svg';
      formatLabel = 'SVG Vector Markup';
      category = 'image';
      detectedMime = 'image/svg+xml';
      confidence = 'probable-format';
      warnings.push('SVG markup may contain embedded scripts; N1 Lens never executes untrusted SVG inline.');
    } else if (
      (lowerHead.startsWith('<?xml') || lowerHead.startsWith('<plist')) &&
      (ext === 'aae' || trimmed.includes('adjustmentFormatIdentifier') || trimmed.includes('adjustmentData'))
    ) {
      formatId = 'aae';
      formatLabel = 'Apple AAE Sidecar (XML Plist)';
      category = 'data';
      detectedMime = 'application/x-apple-aae';
      confidence = 'verified-signature';
    } else if (lowerHead.startsWith('<!doctype html') || lowerHead.startsWith('<html')) {
      formatId = 'html';
      formatLabel = 'HTML Document';
      category = 'document';
      detectedMime = 'text/html';
      confidence = 'probable-format';
      warnings.push('HTML rendered strictly as sanitized plain source code — active scripts are never executed.');
    } else if (lowerHead.startsWith('<?xml') || (/^<[a-zA-Z_][\w:.-]*(\s|>)/.test(trimmed) && trimmed.includes('>'))) {
      formatId = 'xml';
      formatLabel = 'XML Document';
      category = 'data';
      detectedMime = 'application/xml';
      confidence = 'probable-format';
    } else if (
      (trimmed.startsWith('{') || trimmed.startsWith('[')) &&
      file.size <= sliceLen
    ) {
      let validJson = false;
      try {
        JSON.parse(trimmed);
        validJson = true;
      } catch {
        validJson = false;
      }
      formatId = validJson || ext === 'json' ? 'json' : 'text';
      formatLabel = validJson ? 'JSON Data' : 'Text (JSON-like)';
      category = validJson ? 'data' : 'text';
      detectedMime = validJson ? 'application/json' : 'text/plain';
      confidence = validJson ? 'probable-format' : 'extension-only';
    } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      formatId = ext === 'json' ? 'json' : 'text';
      formatLabel = ext === 'json' ? 'JSON Data (Large File Header)' : 'Plain Text';
      category = ext === 'json' ? 'data' : 'text';
      detectedMime = ext === 'json' ? 'application/json' : 'text/plain';
      confidence = 'probable-format';
    } else if (ext === 'csv' || ext === 'tsv' || looksLikeCsv(trimmed)) {
      formatId = 'csv';
      formatLabel = ext === 'tsv' ? 'TSV Tabular Data' : 'CSV Tabular Data';
      category = 'data';
      detectedMime = 'text/csv';
      confidence = 'probable-format';
    } else if (ext === 'md' || ext === 'markdown' || /^#{1,6}\s+\S/m.test(trimmed)) {
      formatId = 'markdown';
      formatLabel = 'Markdown Document';
      category = 'text';
      detectedMime = 'text/markdown';
      confidence = ext === 'md' || ext === 'markdown' ? 'probable-format' : 'extension-only';
    } else {
      formatId = 'text';
      formatLabel = ext === 'txt' || !ext ? 'Plain Text' : `Text Document (.${ext})`;
      category = 'text';
      detectedMime = 'text/plain';
      confidence = 'probable-format';
    }
  } else if (ext && BINARY_EXTENSIONS.has(ext)) {
    formatId = 'unknown';
    formatLabel = `Unverified .${ext.toUpperCase()} File`;
    category = 'unknown';
    detectedMime = declaredMime;
    confidence = file.size < 12 ? 'malformed' : 'extension-only';
    warnings.push(
      `Binary content did not match the verified magic signature expected for .${ext.toUpperCase()}.`
    );
  }

  const isMismatch = checkExtensionMismatch(ext, formatId);
  const isMalformed = confidence === 'malformed';

  if (isMismatch) {
    confidence = 'extension-mismatch';
    warnings.push(
      `Extension mismatch: filename ends with ".${ext}", but binary signature identifies "${formatLabel}".`
    );
  }

  if (formatId === 'unknown' && file.size > 0 && warnings.length === 0) {
    warnings.push('No known magic signature matched in the inspected 64 KB header.');
  }

  return {
    formatId,
    formatLabel,
    category,
    declaredExtension: ext,
    declaredMime,
    detectedMime,
    confidence,
    signatureHex: sigHex,
    containerNote,
    isMismatch,
    isMalformed,
    warnings,
  };
}
