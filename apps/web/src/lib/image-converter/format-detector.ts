import { FormatDetectionResult, InputImageFormat } from './types';

const MIME_BY_FORMAT: Record<InputImageFormat, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
  tiff: 'image/tiff',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  aae: 'application/x-apple-aae+plist',
  unknown: 'application/octet-stream',
};

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start < 0 || start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i] ?? 0);
  }
  return out;
}

function readUInt32BE(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function readUInt32LE(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function findAsciiSubsequence(bytes: Uint8Array, pattern: string, maxOffset = bytes.length): boolean {
  const limit = Math.min(bytes.length, maxOffset) - pattern.length;
  for (let i = 0; i <= limit; i++) {
    let matched = true;
    for (let j = 0; j < pattern.length; j++) {
      if (bytes[i + j] !== pattern.charCodeAt(j)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

export function extractExtension(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || filename;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

function areFormatsCompatible(claimedExt: string, detected: InputImageFormat): boolean {
  if (!claimedExt) return true;
  if (claimedExt === detected) return true;
  if ((claimedExt === 'jpg' || claimedExt === 'jpeg') && (detected === 'jpg' || detected === 'jpeg')) {
    return true;
  }
  if ((claimedExt === 'tif' || claimedExt === 'tiff') && detected === 'tiff') {
    return true;
  }
  if ((claimedExt === 'heic' || claimedExt === 'heif') && (detected === 'heic' || detected === 'heif')) {
    return true;
  }
  return false;
}

function looksLikeExecutableOrScript(bytes: Uint8Array): string | null {
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return 'Windows PE/MZ executable signature detected';
  }
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return 'ELF executable binary signature detected';
  }
  if (bytes.length >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) {
    return 'Shell script (#!) header detected';
  }
  const headText = readAscii(bytes, 0, Math.min(256, bytes.length)).trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<svg')
  ) {
    return 'HTML/Script/SVG text document is not a supported raster image';
  }
  return null;
}

/**
 * Inspects file header magic bytes (up to first 64 KB) to identify real image or AAE format
 * without relying on trusting filename extensions.
 */
export function detectFormatFromBytes(
  headerBytes: Uint8Array,
  filename: string
): FormatDetectionResult {
  const claimedExtension = extractExtension(filename);

  if (headerBytes.length === 0) {
    return {
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      claimedExtension,
      extensionMismatch: false,
      isAnimated: false,
      isValidSignature: false,
      signatureSummary: 'Empty file (0 bytes)',
      warning: 'File is empty (0 bytes) and cannot be processed.',
    };
  }

  // Guard against disguised scripts/executables
  const dangerous = looksLikeExecutableOrScript(headerBytes);
  if (dangerous) {
    return {
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      claimedExtension,
      extensionMismatch: Boolean(claimedExtension),
      isAnimated: false,
      isValidSignature: false,
      signatureSummary: dangerous,
      warning: `Rejected file for safety: ${dangerous}`,
    };
  }

  let detected: InputImageFormat = 'unknown';
  let isAnimated = false;
  let signatureSummary = 'Unrecognized binary header';
  let extraWarning: string | undefined;

  // 1. JPEG (FF D8 FF)
  if (
    headerBytes.length >= 3 &&
    headerBytes[0] === 0xff &&
    headerBytes[1] === 0xd8 &&
    headerBytes[2] === 0xff
  ) {
    detected = claimedExtension === 'jpeg' ? 'jpeg' : 'jpg';
    signatureSummary = 'JPEG SOI marker (FF D8 FF)';
  }
  // 2. PNG (89 50 4E 47 0D 0A 1A 0A)
  else if (
    headerBytes.length >= 8 &&
    headerBytes[0] === 0x89 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x4e &&
    headerBytes[3] === 0x47 &&
    headerBytes[4] === 0x0d &&
    headerBytes[5] === 0x0a &&
    headerBytes[6] === 0x1a &&
    headerBytes[7] === 0x0a
  ) {
    detected = 'png';
    // Check for APNG animation control chunk (acTL) before first IDAT
    const hasAcTl = findAsciiSubsequence(headerBytes, 'acTL', 16384);
    isAnimated = hasAcTl;
    signatureSummary = hasAcTl ? 'APNG signature (animated PNG, acTL chunk)' : 'PNG signature (89 50 4E 47)';
    if (hasAcTl) {
      extraWarning =
        'Animated PNG (APNG) detected. Static conversion renders only the initial composited frame.';
    }
  }
  // 3. WebP (RIFF .... WEBP)
  else if (
    headerBytes.length >= 12 &&
    readAscii(headerBytes, 0, 4) === 'RIFF' &&
    readAscii(headerBytes, 8, 4) === 'WEBP'
  ) {
    detected = 'webp';
    const chunkType = readAscii(headerBytes, 12, 4);
    if (chunkType === 'VP8X' && headerBytes.length >= 21) {
      const flags = headerBytes[20] ?? 0;
      if ((flags & 0x02) !== 0) {
        isAnimated = true;
      }
    } else if (findAsciiSubsequence(headerBytes, 'ANIM', 4096)) {
      isAnimated = true;
    }
    signatureSummary = isAnimated ? 'RIFF/WEBP (animated WebP)' : 'RIFF/WEBP signature';
    if (isAnimated) {
      extraWarning =
        'Animated WebP detected. Static conversion exports only the first frame and does not preserve animation frames.';
    }
  }
  // 4. GIF (GIF87a / GIF89a)
  else if (
    headerBytes.length >= 6 &&
    (readAscii(headerBytes, 0, 6) === 'GIF87a' || readAscii(headerBytes, 0, 6) === 'GIF89a')
  ) {
    detected = 'gif';
    // Count Graphics Control Extension markers (21 F9 04) inside scanned prefix
    let gceCount = 0;
    const scanLen = Math.min(headerBytes.length - 3, 65536);
    for (let i = 6; i < scanLen; i++) {
      if (headerBytes[i] === 0x21 && headerBytes[i + 1] === 0xf9 && headerBytes[i + 2] === 0x04) {
        gceCount++;
        if (gceCount >= 2) break;
      }
    }
    const hasNetscapeLoop = findAsciiSubsequence(headerBytes, 'NETSCAPE2.0', 2048);
    isAnimated = gceCount >= 2 || hasNetscapeLoop;
    signatureSummary = isAnimated ? 'GIF89a animated image stream' : `${readAscii(headerBytes, 0, 6)} static GIF`;
    if (isAnimated) {
      extraWarning =
        'Animated GIF detected. Output formats convert frame 1 only (animation frames are not preserved).';
    }
  }
  // 5. BMP (42 4D)
  else if (
    headerBytes.length >= 18 &&
    headerBytes[0] === 0x42 &&
    headerBytes[1] === 0x4d
  ) {
    const dibSize = readUInt32LE(headerBytes, 14);
    const validDibSizes = new Set([12, 40, 52, 56, 64, 108, 124]);
    if (validDibSizes.has(dibSize)) {
      detected = 'bmp';
      signatureSummary = `Windows BMP (DIB header ${dibSize}B)`;
    }
  }
  // 6. TIFF (II*\0 or MM\0* or BigTIFF)
  else if (
    headerBytes.length >= 8 &&
    ((headerBytes[0] === 0x49 && headerBytes[1] === 0x49 && headerBytes[2] === 0x2a && headerBytes[3] === 0x00) ||
      (headerBytes[0] === 0x4d && headerBytes[1] === 0x4d && headerBytes[2] === 0x00 && headerBytes[3] === 0x2a) ||
      (headerBytes[0] === 0x49 && headerBytes[1] === 0x49 && headerBytes[2] === 0x2b && headerBytes[3] === 0x00) ||
      (headerBytes[0] === 0x4d && headerBytes[1] === 0x4d && headerBytes[2] === 0x00 && headerBytes[3] === 0x2b))
  ) {
    detected = 'tiff';
    signatureSummary = headerBytes[0] === 0x49 ? 'TIFF (Little-Endian II*)' : 'TIFF (Big-Endian MM*)';
  }
  // 7. ISO-BMFF container: HEIC / HEIF / AVIF (....ftyp)
  else if (headerBytes.length >= 12 && readAscii(headerBytes, 4, 4) === 'ftyp') {
    const ftypSize = Math.min(readUInt32BE(headerBytes, 0) || 32, headerBytes.length);
    const majorBrand = readAscii(headerBytes, 8, 4).toLowerCase();
    const compatibleBrands: string[] = [majorBrand];
    for (let pos = 16; pos + 4 <= ftypSize; pos += 4) {
      compatibleBrands.push(readAscii(headerBytes, pos, 4).toLowerCase());
    }

    if (majorBrand === 'avis' || (compatibleBrands.includes('avis') && majorBrand === 'msf1')) {
      detected = 'avif';
      isAnimated = true;
      signatureSummary = `ISO-BMFF AVIF sequence (${majorBrand})`;
      extraWarning =
        'Animated AVIF sequence detected. Static conversion renders only the primary image frame.';
    } else if (majorBrand === 'avif' || compatibleBrands.includes('avif')) {
      detected = 'avif';
      signatureSummary = `ISO-BMFF AVIF (${majorBrand})`;
    } else if (['hevc', 'hevx', 'hems'].includes(majorBrand)) {
      detected = 'heic';
      isAnimated = true;
      signatureSummary = `ISO-BMFF HEVC image sequence (${majorBrand})`;
      extraWarning =
        'Animated/sequence HEIC detected. Only the primary still frame will be converted.';
    } else if (
      ['heic', 'heix', 'heim', 'heis', 'hevm', 'hevs'].includes(majorBrand) ||
      compatibleBrands.some(b => ['heic', 'heix', 'hevc', 'hevx'].includes(b))
    ) {
      detected = claimedExtension === 'heif' ? 'heif' : 'heic';
      signatureSummary = `ISO-BMFF HEIC/HEIF (major: ${majorBrand})`;
    } else if (['mif1', 'mif2', 'msf1'].includes(majorBrand)) {
      detected = 'heif';
      isAnimated = majorBrand === 'msf1';
      signatureSummary = `ISO-BMFF HEIF (${majorBrand})`;
      if (isAnimated) {
        extraWarning = 'Multi-frame HEIF sequence detected. Only the primary frame will be converted.';
      }
    }
  }
  // 8. Apple AAE Adjustment Sidecar (binary plist bplist00 or XML property list)
  else if (
    (headerBytes.length >= 8 && readAscii(headerBytes, 0, 6) === 'bplist') ||
    (claimedExtension === 'aae' && isLikelyXmlPlist(headerBytes)) ||
    isLikelyAaeXmlPlist(headerBytes)
  ) {
    detected = 'aae';
    const isBinary = readAscii(headerBytes, 0, 6) === 'bplist';
    signatureSummary = isBinary
      ? 'Apple Binary Property List (bplist) sidecar'
      : 'Apple XML Property List (AAE adjustment sidecar)';
  }

  const isValidSignature = detected !== 'unknown';
  const extensionMismatch =
    isValidSignature &&
    Boolean(claimedExtension) &&
    !areFormatsCompatible(claimedExtension, detected);

  let warning = extraWarning;
  if (extensionMismatch) {
    const mismatchMsg = `Extension mismatch: file is named ".${claimedExtension}" but real file signature is ${detected.toUpperCase()}.`;
    warning = warning ? `${mismatchMsg} ${warning}` : mismatchMsg;
  } else if (!isValidSignature) {
    warning = `Unsupported or corrupted file header${
      claimedExtension ? ` (extension .${claimedExtension} does not match a valid image signature)` : ''
    }.`;
  }

  return {
    detectedFormat: detected,
    mimeType: MIME_BY_FORMAT[detected],
    claimedExtension,
    extensionMismatch,
    isAnimated,
    isValidSignature,
    signatureSummary,
    warning,
  };
}

function isLikelyXmlPlist(bytes: Uint8Array): boolean {
  const sample = readAscii(bytes, 0, Math.min(bytes.length, 512)).trimStart();
  return sample.startsWith('<?xml') || sample.startsWith('<plist') || sample.startsWith('<!DOCTYPE plist');
}

function isLikelyAaeXmlPlist(bytes: Uint8Array): boolean {
  if (!isLikelyXmlPlist(bytes)) return false;
  const sample = readAscii(bytes, 0, Math.min(bytes.length, 2048));
  return sample.includes('<plist') && sample.includes('adjustment');
}

/**
 * Reads only the initial header bytes lazily from a File/Blob without pulling large files into memory.
 */
export async function detectFileFormat(file: File): Promise<FormatDetectionResult> {
  const slice = file.slice(0, 65536);
  const buffer = await slice.arrayBuffer();
  return detectFormatFromBytes(new Uint8Array(buffer), file.name);
}
