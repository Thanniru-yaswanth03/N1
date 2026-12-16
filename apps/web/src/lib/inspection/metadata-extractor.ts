import { parseAaeBuffer } from '../image-converter/aae-parser';
import { getDirectoryPath } from '../image-converter/aae-matcher';
import { extractExifSummary } from '../image-converter/metadata';
import type {
  AaeInspectionDetails,
  ArchiveEntrySummary,
  ArchiveInspectionDetails,
  FormatDetectionResult,
  ImageInspectionDetails,
  InspectedFileRecord,
  MediaInspectionDetails,
  PdfInspectionDetails,
  TextInspectionDetails,
} from './types';

const COMPLETE_TEXT_LIMIT = 1024 * 1024; // 1 MB complete scan; larger files sample cleanly
const SAMPLE_TEXT_BYTES = 512 * 1024;
const MAX_ARCHIVE_ENTRIES = 500;
const ZIP_BOMB_RATIO = 100;
const ZIP_BOMB_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(w: number, h: number): string {
  if (w <= 0 || h <= 0) return 'Unknown';
  const d = gcd(w, h);
  const rw = Math.round(w / d);
  const rh = Math.round(h / d);
  if (rw <= 32 && rh <= 32) {
    return `${rw}:${rh} (${(w / h).toFixed(2)})`;
  }
  return `${(w / h).toFixed(2)} : 1`;
}

function readU16BE(bytes: Uint8Array, o: number): number {
  return ((bytes[o] ?? 0) << 8) | (bytes[o + 1] ?? 0);
}

function readU16LE(bytes: Uint8Array, o: number): number {
  return (bytes[o] ?? 0) | ((bytes[o + 1] ?? 0) << 8);
}

function readU32BE(bytes: Uint8Array, o: number): number {
  return (
    (((bytes[o] ?? 0) << 24) |
      ((bytes[o + 1] ?? 0) << 16) |
      ((bytes[o + 2] ?? 0) << 8) |
      (bytes[o + 3] ?? 0)) >>>
    0
  );
}

function readU32LE(bytes: Uint8Array, o: number): number {
  return (
    ((bytes[o] ?? 0) |
      ((bytes[o + 1] ?? 0) << 8) |
      ((bytes[o + 2] ?? 0) << 16) |
      ((bytes[o + 3] ?? 0) << 24)) >>>
    0
  );
}

function bytesToAscii(bytes: Uint8Array, start: number, len: number): string {
  const end = Math.min(bytes.length, start + len);
  let out = '';
  for (let i = start; i < end; i++) {
    const b = bytes[i] ?? 0;
    out += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  return out;
}

function parsePngHeader(bytes: Uint8Array): Partial<ImageInspectionDetails> | null {
  if (bytes.length < 29 || bytesToAscii(bytes, 12, 4) !== 'IHDR') return null;
  const width = readU32BE(bytes, 16);
  const height = readU32BE(bytes, 20);
  const bitDepth = bytes[24] ?? 8;
  const colorType = bytes[25] ?? 2;

  const colorMap: Record<number, string> = {
    0: 'Grayscale',
    2: 'RGB Truecolor',
    3: 'Indexed Palette',
    4: 'Grayscale + Alpha',
    6: 'RGBA Truecolor + Alpha',
  };

  let hasTransparency = colorType === 4 || colorType === 6;
  let isAnimated = false;
  let hasColorProfile = false;

  // Walk PNG chunks inside header slice safely
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const chunkLen = readU32BE(bytes, pos);
    const type = bytesToAscii(bytes, pos + 4, 4);
    if (type === 'tRNS') hasTransparency = true;
    if (type === 'acTL') isAnimated = true;
    if (type === 'iCCP' || type === 'sRGB') hasColorProfile = true;
    if (type === 'IDAT' || type === 'IEND') break;
    const step = 12 + chunkLen;
    if (step <= 0 || pos + step > bytes.length) break;
    pos += step;
  }

  return {
    width,
    height,
    bitDepth,
    colorModel: colorMap[colorType] ?? `PNG ColorType ${colorType}`,
    hasTransparency,
    isAnimated,
    hasColorProfile,
  };
}

function parseJpegHeader(bytes: Uint8Array): Partial<ImageInspectionDetails> | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let width = 0;
  let height = 0;
  let bitDepth: number | undefined;
  let colorModel: string | undefined;
  let hasColorProfile = false;

  let pos = 2;
  while (pos + 4 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      pos += 1;
      continue;
    }
    const marker = bytes[pos + 1] ?? 0;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const segLen = readU16BE(bytes, pos + 2);
    if (segLen < 2) break;

    if (marker === 0xe2 && bytesToAscii(bytes, pos + 4, 11) === 'ICC_PROFILE') {
      hasColorProfile = true;
    }

    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && pos + 9 < bytes.length) {
      bitDepth = bytes[pos + 4];
      height = readU16BE(bytes, pos + 5);
      width = readU16BE(bytes, pos + 7);
      const components = bytes[pos + 9] ?? 3;
      colorModel =
        components === 1
          ? 'Grayscale'
          : components === 3
            ? 'YCbCr / RGB'
            : components === 4
              ? 'CMYK / YCCK'
              : `${components}-Channel`;
      break;
    }

    pos += 2 + segLen;
  }

  if (width <= 0 || height <= 0) return null;
  return {
    width,
    height,
    bitDepth,
    colorModel,
    hasTransparency: false,
    isAnimated: false,
    hasColorProfile,
  };
}

function parseGifHeader(bytes: Uint8Array): Partial<ImageInspectionDetails> | null {
  if (bytes.length < 13) return null;
  const width = readU16LE(bytes, 6);
  const height = readU16LE(bytes, 8);
  const packed = bytes[10] ?? 0;
  const colorResolution = ((packed >> 4) & 0x07) + 1;
  const ascii = bytesToAscii(bytes, 0, Math.min(bytes.length, 4096));
  const isAnimated = ascii.includes('NETSCAPE2.0') || ascii.includes('ANIMEXTS1.0');
  return {
    width,
    height,
    bitDepth: colorResolution,
    colorModel: 'Indexed Palette (GIF)',
    hasTransparency: true,
    isAnimated,
  };
}

function parseBmpHeader(bytes: Uint8Array): Partial<ImageInspectionDetails> | null {
  if (bytes.length < 30 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return null;
  const width = readU32LE(bytes, 18);
  const height = Math.abs((readU32LE(bytes, 22) << 0) >> 0);
  const bitDepth = readU16LE(bytes, 28);
  return {
    width,
    height,
    bitDepth,
    colorModel: bitDepth === 32 ? 'BGRA' : bitDepth === 24 ? 'BGR' : `${bitDepth}-bit BMP`,
    hasTransparency: bitDepth === 32,
    isAnimated: false,
  };
}

function parseWebpHeader(bytes: Uint8Array): Partial<ImageInspectionDetails> | null {
  if (bytes.length < 30) return null;
  const chunk = bytesToAscii(bytes, 12, 4);
  if (chunk === 'VP8X' && bytes.length >= 30) {
    const flags = bytes[20] ?? 0;
    const width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
    const height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
    return {
      width,
      height,
      colorModel: 'WebP Extended',
      hasColorProfile: Boolean(flags & 0x20),
      hasTransparency: Boolean(flags & 0x10),
      isAnimated: Boolean(flags & 0x02),
    };
  }
  if (chunk === 'VP8 ' && bytes.length >= 30) {
    const width = readU16LE(bytes, 26) & 0x3fff;
    const height = readU16LE(bytes, 28) & 0x3fff;
    return { width, height, colorModel: 'WebP Lossy (YUV)', hasTransparency: false, isAnimated: false };
  }
  if (chunk === 'VP8L' && bytes.length >= 25) {
    const b0 = bytes[21] ?? 0;
    const b1 = bytes[22] ?? 0;
    const b2 = bytes[23] ?? 0;
    const b3 = bytes[24] ?? 0;
    const bits = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return {
      width,
      height,
      colorModel: 'WebP Lossless (ARGB)',
      hasTransparency: Boolean((bits >> 28) & 1),
      isAnimated: false,
    };
  }
  return null;
}

async function probeBrowserImageDims(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number } | null>(resolve => {
      const img = new Image();
      img.onload = () => {
        resolve(
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? { width: img.naturalWidth, height: img.naturalHeight }
            : null
        );
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function extractImageDetails(
  file: File,
  detection: FormatDetectionResult
): Promise<ImageInspectionDetails | undefined> {
  const slice = new Uint8Array(await file.slice(0, Math.min(file.size, 128 * 1024)).arrayBuffer());

  let parsed: Partial<ImageInspectionDetails> | null = null;
  if (detection.formatId === 'png') parsed = parsePngHeader(slice);
  else if (detection.formatId === 'jpeg') parsed = parseJpegHeader(slice);
  else if (detection.formatId === 'gif') parsed = parseGifHeader(slice);
  else if (detection.formatId === 'bmp') parsed = parseBmpHeader(slice);
  else if (detection.formatId === 'webp') parsed = parseWebpHeader(slice);
  else if (detection.formatId === 'svg') {
    const svgText = new TextDecoder('utf-8', { fatal: false }).decode(slice);
    const vbMatch = /viewBox\s*=\s*["'][\s0-9.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)["']/i.exec(svgText);
    const wMatch = /\bwidth\s*=\s*["'](\d+)/i.exec(svgText);
    const hMatch = /\bheight\s*=\s*["'](\d+)/i.exec(svgText);
    const width = wMatch ? Number(wMatch[1]) : vbMatch ? Math.round(Number(vbMatch[1])) : 0;
    const height = hMatch ? Number(hMatch[1]) : vbMatch ? Math.round(Number(vbMatch[2])) : 0;
    parsed = {
      width,
      height,
      colorModel: 'Vector XML Markup (SVG)',
      hasTransparency: true,
      isAnimated: /<animate/i.test(svgText),
    };
  }

  if (!parsed?.width || !parsed?.height) {
    if (detection.formatId !== 'svg') {
      const dims = await probeBrowserImageDims(file);
      if (dims) {
        parsed = { ...parsed, width: dims.width, height: dims.height };
      }
    }
  }

  let exif: Awaited<ReturnType<typeof extractExifSummary>> | undefined;
  if (['jpeg', 'tiff', 'heic', 'avif', 'webp'].includes(detection.formatId)) {
    try {
      exif = await extractExifSummary(file);
    } catch {
      exif = undefined;
    }
  }

  const width = parsed?.width ?? 0;
  const height = parsed?.height ?? 0;
  const megapixels = width > 0 && height > 0 ? Number(((width * height) / 1_000_000).toFixed(2)) : 0;
  const estimatedDecodedRamBytes = width > 0 && height > 0 ? width * height * 4 : 0;

  return {
    width,
    height,
    megapixels,
    aspectRatio: formatAspectRatio(width, height),
    bitDepth: parsed?.bitDepth,
    colorModel: parsed?.colorModel ?? detection.formatLabel,
    hasTransparency: parsed?.hasTransparency,
    isAnimated: parsed?.isAnimated,
    orientation: exif?.orientation,
    hasColorProfile: parsed?.hasColorProfile,
    hasGpsMetadata: Boolean(exif?.hasGps),
    estimatedDecodedRamBytes,
    cameraMake: exif?.make,
    cameraModel: exif?.model,
    dateTaken: exif?.dateTimeOriginal,
    exposureTime: exif?.exposureTime,
    fNumber: exif?.fNumber,
    iso: exif?.iso,
  };
}

export async function extractPdfDetails(file: File): Promise<PdfInspectionDetails> {
  const headBytes = new Uint8Array(await file.slice(0, Math.min(file.size, 64 * 1024)).arrayBuffer());
  const headText = bytesToAscii(headBytes, 0, headBytes.length);
  const verMatch = /%PDF-(\d\.\d)/.exec(headText);
  const pdfVersion = verMatch ? verMatch[1]! : 'Unknown';

  // Bounded keyword check without executing anything
  const tailSlice =
    file.size > 64 * 1024
      ? bytesToAscii(
          new Uint8Array(await file.slice(Math.max(0, file.size - 64 * 1024), file.size).arrayBuffer()),
          0,
          64 * 1024
        )
      : '';
  const combinedSample = `${headText}\n${tailSlice}`;
  const hasJavaScriptMarkers = /\/(JavaScript|JS)\b/.test(combinedSample);
  const hasAttachmentMarkers = /\/EmbeddedFiles\b/.test(combinedSample);

  try {
    const raw = await file.arrayBuffer();
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const doc = await PDFDocument.load(raw, { ignoreEncryption: false, updateMetadata: false });
    const pages = doc.getPages();
    const first = pages[0];
    const size = first ? first.getSize() : null;
    const hasFormFields = Boolean(doc.catalog.get(PDFName.of('AcroForm')));

    return {
      pdfVersion,
      pageCount: pages.length,
      pageDimensions: size ? `${Math.round(size.width)} × ${Math.round(size.height)} pt` : undefined,
      title: doc.getTitle() || undefined,
      author: doc.getAuthor() || undefined,
      creator: doc.getCreator() || undefined,
      producer: doc.getProducer() || undefined,
      creationDate: doc.getCreationDate()?.toUTCString(),
      modificationDate: doc.getModificationDate()?.toUTCString(),
      isEncrypted: doc.isEncrypted,
      hasFormFields,
      hasJavaScriptMarkers,
      hasAttachmentMarkers,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const isEncrypted = msg.includes('encrypt') || /\/Encrypt\b/.test(combinedSample);
    return {
      pdfVersion,
      pageCount: null,
      isEncrypted,
      hasJavaScriptMarkers,
      hasAttachmentMarkers,
    };
  }
}

export async function extractMediaDetails(
  file: File,
  detection: FormatDetectionResult
): Promise<MediaInspectionDetails> {
  const kind: 'audio' | 'video' = detection.category === 'audio' ? 'audio' : 'video';
  const header = new Uint8Array(await file.slice(0, Math.min(file.size, 64 * 1024)).arrayBuffer());

  let audioChannels: number | undefined;
  let sampleRateHz: number | undefined;
  let bitsPerSample: number | undefined;
  let durationSeconds: number | undefined;
  let codecHint: string | undefined;

  // WAV fmt header parse
  if (detection.formatId === 'wav' && header.length >= 44) {
    const pos = bytesToAscii(header, 0, Math.min(header.length, 4096)).indexOf('fmt ');
    if (pos !== -1 && pos + 24 <= header.length) {
      const audioFormat = readU16LE(header, pos + 8);
      audioChannels = readU16LE(header, pos + 10);
      sampleRateHz = readU32LE(header, pos + 12);
      const byteRate = readU32LE(header, pos + 16);
      bitsPerSample = readU16LE(header, pos + 22);
      codecHint = audioFormat === 1 ? 'PCM Uncompressed' : `WAVE Format Tag ${audioFormat}`;
      if (byteRate > 0 && file.size > 44) {
        durationSeconds = Number(((file.size - 44) / byteRate).toFixed(2));
      }
    }
  } else if (detection.formatId === 'flac' && header.length >= 42) {
    // STREAMINFO block starts at byte 4 (4-byte header + 34 bytes data)
    const sampleRate =
      ((header[18] ?? 0) << 12) | ((header[19] ?? 0) << 4) | (((header[20] ?? 0) & 0xf0) >> 4);
    if (sampleRate > 0) {
      sampleRateHz = sampleRate;
      audioChannels = (((header[20] ?? 0) >> 1) & 0x07) + 1;
      bitsPerSample = ((((header[20] ?? 0) & 0x01) << 4) | (((header[21] ?? 0) & 0xf0) >> 4)) + 1;
      const totalSamplesHi = BigInt((header[21] ?? 0) & 0x0f) << 32n;
      const totalSamplesLo = BigInt(readU32BE(header, 22));
      const totalSamples = Number(totalSamplesHi | totalSamplesLo);
      if (totalSamples > 0) {
        durationSeconds = Number((totalSamples / sampleRate).toFixed(2));
      }
      codecHint = 'FLAC Lossless Stream';
    }
  }

  let width: number | undefined;
  let height: number | undefined;
  let browserPlayable = false;
  let limitationNote: string | undefined;

  if (typeof document !== 'undefined') {
    const el = document.createElement(kind);
    browserPlayable = Boolean(el.canPlayType(detection.detectedMime || file.type));
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>(resolve => {
        const timer = setTimeout(() => resolve(), 1800);
        el.preload = 'metadata';
        el.onloadedmetadata = () => {
          clearTimeout(timer);
          if (Number.isFinite(el.duration) && el.duration > 0) {
            durationSeconds = Number(el.duration.toFixed(2));
          }
          if (kind === 'video') {
            const vid = el as HTMLVideoElement;
            if (vid.videoWidth > 0 && vid.videoHeight > 0) {
              width = vid.videoWidth;
              height = vid.videoHeight;
            }
          }
          browserPlayable = true;
          resolve();
        };
        el.onerror = () => {
          clearTimeout(timer);
          limitationNote =
            'Browser could not natively decode this media container metadata without an external codec.';
          resolve();
        };
        el.src = url;
      });
    } finally {
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
    }
  }

  const estimatedBitrateKbps =
    durationSeconds && durationSeconds > 0
      ? Math.round((file.size * 8) / durationSeconds / 1000)
      : undefined;

  return {
    kind,
    durationSeconds,
    width,
    height,
    container: detection.formatLabel,
    codecHint: codecHint ?? (detection.containerNote ? 'Container Only (See Note)' : undefined),
    audioChannels,
    sampleRateHz,
    bitsPerSample,
    estimatedBitrateKbps,
    browserPlayable,
    limitationNote: limitationNote ?? detection.containerNote,
  };
}

export async function extractTextDetails(
  file: File,
  detection: FormatDetectionResult
): Promise<TextInspectionDetails> {
  const isSampled = file.size > COMPLETE_TEXT_LIMIT;
  const bytesToRead = isSampled ? SAMPLE_TEXT_BYTES : file.size;
  const rawBytes = new Uint8Array(await file.slice(0, bytesToRead).arrayBuffer());

  let bom: TextInspectionDetails['bom'] = 'none';
  let encoding = 'UTF-8';
  if (rawBytes.length >= 3 && rawBytes[0] === 0xef && rawBytes[1] === 0xbb && rawBytes[2] === 0xbf) {
    bom = 'UTF-8';
  } else if (rawBytes.length >= 2 && rawBytes[0] === 0xff && rawBytes[1] === 0xfe) {
    bom = 'UTF-16 LE';
    encoding = 'utf-16le';
  } else if (rawBytes.length >= 2 && rawBytes[0] === 0xfe && rawBytes[1] === 0xff) {
    bom = 'UTF-16 BE';
    encoding = 'utf-16be';
  }

  const decoderEncoding = bom === 'UTF-16 LE' ? 'utf-16le' : bom === 'UTF-16 BE' ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(decoderEncoding, { fatal: false }).decode(rawBytes).replace(/^\uFEFF/, '');

  const hasCrlf = text.includes('\r\n');
  const withoutCrlf = text.replace(/\r\n/g, '');
  const hasLf = withoutCrlf.includes('\n');
  const hasCr = withoutCrlf.includes('\r');

  const newlineCount = Number(hasCrlf) + Number(hasLf) + Number(hasCr);
  const newlineFormat: TextInspectionDetails['newlineFormat'] =
    newlineCount > 1
      ? 'Mixed'
      : hasCrlf
        ? 'CRLF'
        : hasLf
          ? 'LF'
          : hasCr
            ? 'CR'
            : 'Single-line';

  const lines = text.length > 0 ? text.split(/\r\n|\n|\r/) : [];
  const trimmedWords = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;

  let jsonValid: boolean | undefined;
  let jsonSummary: string | undefined;
  if (detection.formatId === 'json' && !isSampled) {
    try {
      const parsed = JSON.parse(text);
      jsonValid = true;
      if (Array.isArray(parsed)) {
        jsonSummary = `Valid JSON array (${parsed.length} items)`;
      } else if (parsed && typeof parsed === 'object') {
        jsonSummary = `Valid JSON object (${Object.keys(parsed as object).length} top-level keys)`;
      } else {
        jsonSummary = `Valid JSON primitive (${typeof parsed})`;
      }
    } catch (err) {
      jsonValid = false;
      jsonSummary = err instanceof Error ? err.message : 'Invalid JSON syntax';
    }
  }

  let xmlValid: boolean | undefined;
  let xmlSummary: string | undefined;
  if ((detection.formatId === 'xml' || detection.formatId === 'svg') && !isSampled) {
    if (/<!ENTITY\b/i.test(text)) {
      xmlValid = false;
      xmlSummary = 'Blocked DTD <!ENTITY> declaration for safe XML parsing.';
    } else if (typeof DOMParser !== 'undefined') {
      const parsedDoc = new DOMParser().parseFromString(text, 'application/xml');
      const errNode = parsedDoc.querySelector('parsererror');
      xmlValid = !errNode;
      xmlSummary = errNode
        ? 'Malformed XML structure'
        : `Well-formed XML (root <${parsedDoc.documentElement?.tagName ?? 'root'}>)`;
    }
  }

  let csvDelimiter: string | undefined;
  let csvColumns: number | undefined;
  if (detection.formatId === 'csv' && lines.length > 0) {
    const first = lines[0] ?? '';
    const counts = [
      { label: 'Comma (,)', d: ',', n: first.split(',').length },
      { label: 'Semicolon (;)', d: ';', n: first.split(';').length },
      { label: 'Tab (\\t)', d: '\t', n: first.split('\t').length },
    ].sort((a, b) => b.n - a.n);
    if (counts[0] && counts[0].n > 1) {
      csvDelimiter = counts[0].label;
      csvColumns = counts[0].n;
    }
  }

  return {
    encoding: bom === 'none' ? 'UTF-8 / ASCII Compatible' : encoding,
    bom,
    newlineFormat,
    lineCount: lines.length,
    charCount: text.length,
    wordCount: trimmedWords,
    isSampled,
    sampledBytes: bytesToRead,
    jsonValid,
    jsonSummary,
    xmlValid,
    xmlSummary,
    csvDelimiter,
    csvColumns,
  };
}

function isUnsafeArchivePath(name: string): boolean {
  const normalized = name.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return true;
  return normalized.split('/').some(seg => seg === '..');
}

async function parseZipCentralDirectory(file: File): Promise<ArchiveInspectionDetails> {
  const tailLen = Math.min(file.size, 65 * 1024 + 22);
  const tailOffset = file.size - tailLen;
  const tail = new Uint8Array(await file.slice(tailOffset, file.size).arrayBuffer());

  // Locate End of Central Directory (PK\x05\x06) scanning backwards safely
  let eocdOffset = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    return {
      format: 'zip',
      entryCount: null,
      entriesTruncated: false,
      totalCompressedBytes: file.size,
      totalUncompressedBytes: 0,
      bombRisk: false,
      unsafePathsCount: 0,
      entries: [],
      note: 'ZIP End-of-Central-Directory record missing or truncated; file may be malformed.',
    };
  }

  const totalEntries = readU16LE(tail, eocdOffset + 10);
  const cdSize = readU32LE(tail, eocdOffset + 12);
  const cdOffset = readU32LE(tail, eocdOffset + 16);

  // Bounded Central Directory read (never allocate huge CDs)
  const boundedCdSize = Math.min(cdSize, 4 * 1024 * 1024);
  const cdBytes = new Uint8Array(
    await file.slice(cdOffset, Math.min(file.size, cdOffset + boundedCdSize)).arrayBuffer()
  );

  const entries: ArchiveEntrySummary[] = [];
  let pos = 0;
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let unsafePathsCount = 0;

  while (pos + 46 <= cdBytes.length && entries.length < MAX_ARCHIVE_ENTRIES) {
    if (
      cdBytes[pos] !== 0x50 ||
      cdBytes[pos + 1] !== 0x4b ||
      cdBytes[pos + 2] !== 0x01 ||
      cdBytes[pos + 3] !== 0x02
    ) {
      break;
    }
    const compressedBytes = readU32LE(cdBytes, pos + 20);
    const uncompressedBytes = readU32LE(cdBytes, pos + 24);
    const nameLen = readU16LE(cdBytes, pos + 28);
    const extraLen = readU16LE(cdBytes, pos + 30);
    const commentLen = readU16LE(cdBytes, pos + 32);

    const nameSlice = cdBytes.subarray(pos + 46, Math.min(cdBytes.length, pos + 46 + nameLen));
    const name = new TextDecoder('utf-8', { fatal: false }).decode(nameSlice);
    const unsafePath = isUnsafeArchivePath(name);
    if (unsafePath) unsafePathsCount += 1;

    totalCompressed += compressedBytes;
    totalUncompressed += uncompressedBytes;
    entries.push({ name, compressedBytes, uncompressedBytes, unsafePath });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  const ratio = totalCompressed > 0 ? totalUncompressed / totalCompressed : 1;
  const bombRisk = ratio > ZIP_BOMB_RATIO || totalUncompressed > ZIP_BOMB_UNCOMPRESSED_BYTES;

  return {
    format: 'zip',
    entryCount: totalEntries,
    entriesTruncated: totalEntries > entries.length,
    totalCompressedBytes: totalCompressed,
    totalUncompressedBytes: totalUncompressed,
    bombRisk,
    unsafePathsCount,
    entries,
    note:
      'Central directory metadata read without decompressing entries. Ratio checks flag potential decompression bombs.',
  };
}

async function parseTarHeaders(file: File): Promise<ArchiveInspectionDetails> {
  const entries: ArchiveEntrySummary[] = [];
  let offset = 0;
  let totalUncompressed = 0;
  let unsafePathsCount = 0;

  while (offset + 512 <= file.size && entries.length < MAX_ARCHIVE_ENTRIES) {
    const block = new Uint8Array(await file.slice(offset, offset + 512).arrayBuffer());
    const allZero = block.every(b => b === 0);
    if (allZero) break;

    const rawName = new TextDecoder('utf-8', { fatal: false }).decode(block.subarray(0, 100)).split('\0')[0] || '';
    const sizeOctal = bytesToAscii(block, 124, 12).replace(/\0/g, '').trim();
    const uncompressedBytes = parseInt(sizeOctal || '0', 8) || 0;
    const unsafePath = isUnsafeArchivePath(rawName);
    if (unsafePath) unsafePathsCount += 1;

    if (rawName) {
      totalUncompressed += uncompressedBytes;
      entries.push({
        name: rawName,
        compressedBytes: uncompressedBytes,
        uncompressedBytes,
        unsafePath,
      });
    }

    const dataBlocks = Math.ceil(uncompressedBytes / 512);
    offset += 512 + dataBlocks * 512;
  }

  return {
    format: 'tar',
    entryCount: entries.length,
    entriesTruncated: offset < file.size,
    totalCompressedBytes: file.size,
    totalUncompressedBytes: totalUncompressed,
    bombRisk: false,
    unsafePathsCount,
    entries,
    note: 'TAR header walk completed without extracting entry payloads.',
  };
}

export async function extractArchiveDetails(
  file: File,
  detection: FormatDetectionResult
): Promise<ArchiveInspectionDetails | undefined> {
  if (detection.formatId === 'zip' || detection.formatId === 'docx' || detection.formatId === 'xlsx' || detection.formatId === 'pptx') {
    return await parseZipCentralDirectory(file);
  }
  if (detection.formatId === 'tar') {
    return await parseTarHeaders(file);
  }
  if (detection.formatId === 'gzip' || detection.formatId === '7z' || detection.formatId === 'rar') {
    return {
      format: detection.formatId as 'gzip' | '7z' | 'rar',
      entryCount: null,
      entriesTruncated: false,
      totalCompressedBytes: file.size,
      totalUncompressedBytes: 0,
      bombRisk: false,
      unsafePathsCount: 0,
      entries: [],
      note: `${detection.formatLabel} verified by header signature; full entry listing requires streaming decompression (intentionally omitted for safety).`,
    };
  }
  return undefined;
}

export async function extractAaeDetails(file: File): Promise<AaeInspectionDetails> {
  const bounded = await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer();
  const parsed = await parseAaeBuffer(new Uint8Array(bounded));
  const opCount = parsed.operations.length;
  const plistFormat =
    parsed.format === 'xml-plist'
      ? 'xml'
      : parsed.format === 'binary-plist'
        ? 'binary'
        : 'unknown';
  const summaryParts: string[] = [];
  if (opCount > 0) summaryParts.push(`${opCount} parsed adjustment(s)`);
  if (parsed.hasUnsupportedOpaqueAdjustments) summaryParts.push('contains proprietary Apple binary adjustmentData');
  if (parsed.rawAdjustmentDataLength > 0 && opCount === 0) {
    summaryParts.push(`${parsed.rawAdjustmentDataLength} bytes adjustmentData`);
  }
  return {
    plistFormat,
    formatIdentifier: parsed.adjustmentFormatIdentifier,
    formatVersion: parsed.adjustmentFormatVersion,
    adjustmentCount: opCount,
    summaryText: summaryParts.join(' • ') || 'Apple Photos plist sidecar',
    matchStatus: 'missing',
    candidateIds: [],
  };
}

const IMAGE_CANDIDATE_FORMATS = new Set(['jpeg', 'heic', 'png', 'webp', 'tiff']);

function baseNameWithoutExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return (idx > 0 ? name.slice(0, idx) : name).toLowerCase();
}

export function matchInspectionAaeCompanions(
  items: InspectedFileRecord[]
): InspectedFileRecord[] {
  const images = items.filter(it => IMAGE_CANDIDATE_FORMATS.has(it.detection.formatId));
  return items.map(it => {
    if (it.detection.formatId !== 'aae' || !it.aae) return it;

    const aaeBase = baseNameWithoutExt(it.name);
    const aaeDir = getDirectoryPath(it.relativePath || it.name).toLowerCase();
    const sameBase = images.filter(img => baseNameWithoutExt(img.name) === aaeBase);
    const sameDir = sameBase.filter(
      img => getDirectoryPath(img.relativePath || img.name).toLowerCase() === aaeDir
    );

    const candidates = sameDir.length > 0 ? sameDir : sameBase;
    const candidateIds = candidates.map(c => c.id);
    const manualPreserved =
      it.aae.matchedOriginalId && candidateIds.includes(it.aae.matchedOriginalId)
        ? it.aae.matchedOriginalId
        : undefined;

    if (candidates.length === 0) {
      return {
        ...it,
        aae: {
          ...it.aae,
          matchStatus: 'missing',
          candidateIds: [],
          matchedOriginalId: undefined,
        },
      };
    }

    if (candidates.length === 1 || manualPreserved) {
      return {
        ...it,
        aae: {
          ...it.aae,
          matchStatus: 'matched',
          candidateIds,
          matchedOriginalId: manualPreserved ?? candidates[0]!.id,
        },
      };
    }

    return {
      ...it,
      aae: {
        ...it.aae,
        matchStatus: 'ambiguous',
        candidateIds,
        matchedOriginalId: undefined,
      },
    };
  });
}
