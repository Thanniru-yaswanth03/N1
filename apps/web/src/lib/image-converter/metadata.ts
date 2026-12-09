import { ExifSummary, InputImageFormat, MetadataMode, OutputImageFormat } from './types';

// Standard IEEE 802.3 CRC-32 lookup table for PNG eXIf chunk integrity
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(chunks: Uint8Array[]): number {
  let c = 0xffffffff;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      c = CRC_TABLE[(c ^ chunk[i]!) & 0xff]! ^ (c >>> 8);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start < 0 || start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i] ?? 0);
  }
  return out;
}

function readU16(view: DataView, offset: number, le: boolean): number {
  return offset + 2 <= view.byteLength ? view.getUint16(offset, le) : 0;
}

function readU32(view: DataView, offset: number, le: boolean): number {
  return offset + 4 <= view.byteLength ? view.getUint32(offset, le) : 0;
}

function writeU16(view: DataView, offset: number, val: number, le: boolean): void {
  if (offset + 2 <= view.byteLength) view.setUint16(offset, val, le);
}

/**
 * Extracts readable camera/image EXIF summary lazily from File/Buffer via exifr.
 */
export async function extractExifSummary(fileOrBuffer: Blob | ArrayBuffer | Uint8Array): Promise<ExifSummary> {
  const empty: ExifSummary = { hasGps: false, rawTagsCount: 0 };
  try {
    const exifr = await import('exifr');
    // Limit read to initial 512 KB when passing Blob/File to avoid loading gigantic raw streams unnecessarily
    const input =
      fileOrBuffer instanceof Blob
        ? await fileOrBuffer.slice(0, Math.min(fileOrBuffer.size, 512 * 1024)).arrayBuffer()
        : fileOrBuffer;

    const tags = await exifr.parse(input, {
      tiff: true,
      ifd0: {},
      exif: true,
      gps: true,
      mergeOutput: true,
      sanitize: true,
      reviveValues: true,
    });

    if (!tags || typeof tags !== 'object') return empty;
    const record = tags as Record<string, unknown>;
    const rawTagsCount = Object.keys(record).length;

    const lat = typeof record.latitude === 'number' ? record.latitude : undefined;
    const lon = typeof record.longitude === 'number' ? record.longitude : undefined;
    const hasGps =
      lat !== undefined ||
      lon !== undefined ||
      record.GPSLatitude !== undefined ||
      record.GPSLongitude !== undefined;

    let exposureTime: string | undefined;
    if (typeof record.ExposureTime === 'number' && record.ExposureTime > 0) {
      exposureTime =
        record.ExposureTime < 1
          ? `1/${Math.round(1 / record.ExposureTime)}s`
          : `${record.ExposureTime.toFixed(1)}s`;
    }

    let dateTimeOriginal: string | undefined;
    if (record.DateTimeOriginal instanceof Date) {
      dateTimeOriginal = record.DateTimeOriginal.toISOString();
    } else if (typeof record.DateTimeOriginal === 'string') {
      dateTimeOriginal = record.DateTimeOriginal;
    }

    return {
      make: typeof record.Make === 'string' ? record.Make.trim() : undefined,
      model: typeof record.Model === 'string' ? record.Model.trim() : undefined,
      lensModel: typeof record.LensModel === 'string' ? record.LensModel.trim() : undefined,
      dateTimeOriginal,
      orientation: typeof record.Orientation === 'number' ? record.Orientation : undefined,
      exposureTime,
      fNumber: typeof record.FNumber === 'number' ? record.FNumber : undefined,
      iso: typeof record.ISO === 'number' ? record.ISO : undefined,
      focalLength: typeof record.FocalLength === 'number' ? record.FocalLength : undefined,
      hasGps,
      gpsLatitude: lat,
      gpsLongitude: lon,
      colorSpace:
        record.ColorSpace === 1
          ? 'sRGB'
          : record.ColorSpace === 65535
          ? 'Uncalibrated / Display P3'
          : undefined,
      rawTagsCount,
    };
  } catch {
    return empty;
  }
}

/**
 * Extracts raw TIFF-header EXIF bytes from JPEG, PNG, WebP, or HEIC/HEIF container.
 * Returns raw bytes starting with "II*\0" or "MM\0*".
 */
export function extractRawTiffExifBlock(
  bytes: Uint8Array,
  format: InputImageFormat
): Uint8Array | null {
  try {
    if (format === 'jpg' || format === 'jpeg') {
      if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
      let pos = 2;
      while (pos + 4 <= bytes.length) {
        if (bytes[pos] !== 0xff) break;
        const marker = bytes[pos + 1]!;
        if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
          pos += 2;
          continue;
        }
        const segLen = (bytes[pos + 2]! << 8) | bytes[pos + 3]!;
        if (segLen < 2 || pos + 2 + segLen > bytes.length) break;
        if (
          marker === 0xe1 &&
          segLen >= 16 &&
          readAscii(bytes, pos + 4, 4) === 'Exif' &&
          bytes[pos + 8] === 0 &&
          bytes[pos + 9] === 0
        ) {
          return bytes.slice(pos + 10, pos + 2 + segLen);
        }
        pos += 2 + segLen;
      }
      return null;
    }

    if (format === 'png') {
      if (bytes.length < 32) return null;
      let pos = 8;
      while (pos + 12 <= bytes.length) {
        const len =
          ((bytes[pos]! << 24) |
            (bytes[pos + 1]! << 16) |
            (bytes[pos + 2]! << 8) |
            bytes[pos + 3]!) >>>
          0;
        const type = readAscii(bytes, pos + 4, 4);
        if (pos + 12 + len > bytes.length) break;
        if (type === 'eXIf') {
          return bytes.slice(pos + 8, pos + 8 + len);
        }
        if (type === 'IEND') break;
        pos += 12 + len;
      }
      return null;
    }

    if (format === 'webp') {
      if (bytes.length < 20 || readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WEBP') {
        return null;
      }
      let pos = 12;
      while (pos + 8 <= bytes.length) {
        const chunkId = readAscii(bytes, pos, 4);
        const chunkSize =
          (bytes[pos + 4]! |
            (bytes[pos + 5]! << 8) |
            (bytes[pos + 6]! << 16) |
            (bytes[pos + 7]! << 24)) >>>
          0;
        const payloadStart = pos + 8;
        if (payloadStart + chunkSize > bytes.length) break;
        if (chunkId === 'EXIF') {
          // Strip optional "Exif\0\0" prefix if present inside WebP EXIF chunk
          if (readAscii(bytes, payloadStart, 4) === 'Exif' && bytes[payloadStart + 4] === 0) {
            return bytes.slice(payloadStart + 6, payloadStart + chunkSize);
          }
          return bytes.slice(payloadStart, payloadStart + chunkSize);
        }
        pos = payloadStart + chunkSize + (chunkSize & 1);
      }
      return null;
    }

    if (format === 'heic' || format === 'heif') {
      // Locate "Exif\0\0" TIFF block inside ISOBMFF Exif item if inline or near start
      for (let i = 16; i + 14 < bytes.length; i++) {
        if (
          bytes[i] === 0x45 && // E
          bytes[i + 1] === 0x78 && // x
          bytes[i + 2] === 0x69 && // i
          bytes[i + 3] === 0x66 && // f
          bytes[i + 4] === 0x00 &&
          bytes[i + 5] === 0x00
        ) {
          const tiffStart = i + 6;
          const isLe = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
          const isBe = bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d;
          if (!isLe && !isBe) continue;
          const tiffView = new DataView(bytes.buffer, bytes.byteOffset + tiffStart);
          const magic = readU16(tiffView, 2, isLe);
          if (magic === 42) {
            // Bounded Exif segment up to 64 KB max or container end
            const maxLen = Math.min(65500, bytes.length - tiffStart);
            return bytes.slice(tiffStart, tiffStart + maxLen);
          }
        }
      }
      return null;
    }

    if (format === 'tiff') {
      // Truncate TIFF header+IFD segment if within 64 KB (Note: TIFF pixel strips may exceed 64 KB; skip raw block copy to avoid bloated APP1)
      return null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Sanitizes a raw TIFF EXIF byte block in-memory:
 * 1. Normalizes IFD0 Orientation (0x0112) to 1 (since output canvas pixels are baked upright).
 * 2. When stripGps = true, removes the GPSInfoIFD pointer (0x8825) from IFD0 AND zeroes all referenced GPS IFD bytes.
 */
export function sanitizeTiffExifBlock(
  rawTiff: Uint8Array,
  options: { stripGps: boolean; normalizeOrientation: boolean }
): { bytes: Uint8Array; gpsStripped: boolean } {
  const out = new Uint8Array(rawTiff);
  let gpsStripped = false;

  if (out.length < 16) return { bytes: out, gpsStripped: false };
  const isLe = out[0] === 0x49 && out[1] === 0x49;
  const isBe = out[0] === 0x4d && out[1] === 0x4d;
  if (!isLe && !isBe) return { bytes: out, gpsStripped: false };

  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  if (readU16(view, 2, isLe) !== 42) return { bytes: out, gpsStripped: false };

  const ifd0Offset = readU32(view, 4, isLe);
  if (ifd0Offset < 8 || ifd0Offset + 2 > out.length) {
    return { bytes: out, gpsStripped: false };
  }

  const entryCount = readU16(view, ifd0Offset, isLe);
  if (entryCount > 512 || ifd0Offset + 2 + entryCount * 12 + 4 > out.length) {
    return { bytes: out, gpsStripped: false };
  }

  const TYPE_SIZES: Record<number, number> = {
    1: 1,
    2: 1,
    3: 2,
    4: 4,
    5: 8,
    7: 1,
    9: 4,
    10: 8,
  };

  let gpsEntryIndex = -1;
  let gpsIfdOffset = 0;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    const tag = readU16(view, entryOffset, isLe);

    if (options.normalizeOrientation && tag === 0x0112) {
      // Orientation tag (SHORT, count=1, value at offset+8)
      writeU16(view, entryOffset + 8, 1, isLe);
    }

    if (options.stripGps && tag === 0x8825) {
      gpsEntryIndex = i;
      gpsIfdOffset = readU32(view, entryOffset + 8, isLe);
    }
  }

  if (options.stripGps && gpsEntryIndex !== -1) {
    // Zero out referenced GPS IFD values & entry table cleanly
    if (gpsIfdOffset >= 8 && gpsIfdOffset + 2 <= out.length) {
      const gpsCount = readU16(view, gpsIfdOffset, isLe);
      if (gpsCount <= 256 && gpsIfdOffset + 2 + gpsCount * 12 <= out.length) {
        for (let g = 0; g < gpsCount; g++) {
          const ge = gpsIfdOffset + 2 + g * 12;
          const type = readU16(view, ge + 2, isLe);
          const count = readU32(view, ge + 4, isLe);
          const totalBytes = (TYPE_SIZES[type] || 1) * count;
          if (totalBytes > 4) {
            const valOffset = readU32(view, ge + 8, isLe);
            if (valOffset >= 8 && valOffset + totalBytes <= out.length) {
              out.fill(0, valOffset, valOffset + totalBytes);
            }
          }
        }
        out.fill(0, gpsIfdOffset, Math.min(out.length, gpsIfdOffset + 2 + gpsCount * 12 + 4));
      }
    }

    // Remove the 0x8825 entry from IFD0 table cleanly by shifting subsequent entries down 12 bytes
    const removePos = ifd0Offset + 2 + gpsEntryIndex * 12;
    const tableEnd = ifd0Offset + 2 + entryCount * 12 + 4; // includes 4-byte nextIFD offset
    out.copyWithin(removePos, removePos + 12, tableEnd);
    out.fill(0, tableEnd - 12, tableEnd);
    writeU16(view, ifd0Offset, entryCount - 1, isLe);
    gpsStripped = true;
  }

  return { bytes: out, gpsStripped };
}

/**
 * Injects sanitized EXIF block into JPEG (APP1), PNG (eXIf), or WebP (EXIF) output Blob.
 * If the target format does not support metadata or EXIF exceeds 64 KB for JPEG APP1, degrades cleanly without corrupting the file.
 */
export async function applyMetadataPolicy(params: {
  encodedBlob: Blob;
  sourceBytes?: Uint8Array;
  sourceFormat: InputImageFormat;
  outputFormat: OutputImageFormat;
  metadataMode: MetadataMode;
  dimensions: { width: number; height: number };
}): Promise<{ blob: Blob; preserved: boolean; gpsStripped: boolean }> {
  const { encodedBlob, sourceBytes, sourceFormat, outputFormat, metadataMode, dimensions } = params;

  if (metadataMode === 'strip-all' || !sourceBytes) {
    return { blob: encodedBlob, preserved: false, gpsStripped: true };
  }

  if (outputFormat === 'bmp' || outputFormat === 'avif') {
    return { blob: encodedBlob, preserved: false, gpsStripped: false };
  }

  const rawTiff = extractRawTiffExifBlock(sourceBytes, sourceFormat);
  if (!rawTiff || rawTiff.length < 16) {
    return { blob: encodedBlob, preserved: false, gpsStripped: false };
  }

  const stripGps = metadataMode === 'preserve-no-gps';
  const { bytes: sanitizedTiff, gpsStripped } = sanitizeTiffExifBlock(rawTiff, {
    stripGps,
    normalizeOrientation: true,
  });

  // Cap JPEG APP1 segment cleanly at 64 KB limit
  if ((outputFormat === 'jpg' || outputFormat === 'jpeg') && sanitizedTiff.length + 8 > 65533) {
    return { blob: encodedBlob, preserved: false, gpsStripped };
  }

  const encodedBytes = new Uint8Array(await encodedBlob.arrayBuffer());

  if (outputFormat === 'jpg' || outputFormat === 'jpeg') {
    if (encodedBytes.length < 4 || encodedBytes[0] !== 0xff || encodedBytes[1] !== 0xd8) {
      return { blob: encodedBlob, preserved: false, gpsStripped };
    }
    const app1Len = 2 + 6 + sanitizedTiff.length;
    const app1 = new Uint8Array(2 + app1Len);
    app1[0] = 0xff;
    app1[1] = 0xe1;
    app1[2] = (app1Len >> 8) & 0xff;
    app1[3] = app1Len & 0xff;
    app1[4] = 0x45; // E
    app1[5] = 0x78; // x
    app1[6] = 0x69; // i
    app1[7] = 0x66; // f
    app1[8] = 0x00;
    app1[9] = 0x00;
    app1.set(sanitizedTiff, 10);

    const out = new Uint8Array(encodedBytes.length + app1.length);
    out.set(encodedBytes.slice(0, 2), 0); // FF D8
    out.set(app1, 2);
    out.set(encodedBytes.slice(2), 2 + app1.length);
    return {
      blob: new Blob([out], { type: 'image/jpeg' }),
      preserved: true,
      gpsStripped,
    };
  }

  if (outputFormat === 'png') {
    // Insert standard eXIf chunk right before first IDAT chunk
    if (encodedBytes.length < 33 || encodedBytes[0] !== 0x89) {
      return { blob: encodedBlob, preserved: false, gpsStripped };
    }
    let insertOffset = 8;
    while (insertOffset + 12 <= encodedBytes.length) {
      const len =
        ((encodedBytes[insertOffset]! << 24) |
          (encodedBytes[insertOffset + 1]! << 16) |
          (encodedBytes[insertOffset + 2]! << 8) |
          encodedBytes[insertOffset + 3]!) >>>
        0;
      const type = readAscii(encodedBytes, insertOffset + 4, 4);
      if (type === 'IDAT' || type === 'IEND') break;
      insertOffset += 12 + len;
    }

    const typeBytes = new Uint8Array([0x65, 0x58, 0x49, 0x66]); // "eXIf"
    const chunkLen = sanitizedTiff.length;
    const chunk = new Uint8Array(12 + chunkLen);
    const cv = new DataView(chunk.buffer);
    cv.setUint32(0, chunkLen, false);
    chunk.set(typeBytes, 4);
    chunk.set(sanitizedTiff, 8);
    cv.setUint32(8 + chunkLen, crc32([typeBytes, sanitizedTiff]), false);

    const out = new Uint8Array(encodedBytes.length + chunk.length);
    out.set(encodedBytes.slice(0, insertOffset), 0);
    out.set(chunk, insertOffset);
    out.set(encodedBytes.slice(insertOffset), insertOffset + chunk.length);
    return {
      blob: new Blob([out], { type: 'image/png' }),
      preserved: true,
      gpsStripped,
    };
  }

  if (outputFormat === 'webp') {
    if (
      encodedBytes.length < 20 ||
      readAscii(encodedBytes, 0, 4) !== 'RIFF' ||
      readAscii(encodedBytes, 8, 4) !== 'WEBP'
    ) {
      return { blob: encodedBlob, preserved: false, gpsStripped };
    }

    const firstChunkType = readAscii(encodedBytes, 12, 4);
    const paddedExifSize = sanitizedTiff.length + (sanitizedTiff.length & 1);
    const exifChunk = new Uint8Array(8 + paddedExifSize);
    exifChunk.set([0x45, 0x58, 0x49, 0x46], 0); // "EXIF"
    new DataView(exifChunk.buffer).setUint32(4, sanitizedTiff.length, true);
    exifChunk.set(sanitizedTiff, 8);

    if (firstChunkType === 'VP8X') {
      // Flip EXIF bit (0x08) on existing VP8X chunk & append EXIF chunk
      const out = new Uint8Array(encodedBytes.length + exifChunk.length);
      out.set(encodedBytes, 0);
      out[20] = (out[20] ?? 0) | 0x08;
      out.set(exifChunk, encodedBytes.length);
      new DataView(out.buffer).setUint32(4, out.length - 8, true);
      return {
        blob: new Blob([out], { type: 'image/webp' }),
        preserved: true,
        gpsStripped,
      };
    }

    if (firstChunkType === 'VP8 ' || firstChunkType === 'VP8L') {
      // Wrap simple WebP into VP8X extended chunk + original bitstream chunk + EXIF chunk
      const vp8xChunk = new Uint8Array(18);
      vp8xChunk.set([0x56, 0x50, 0x38, 0x58], 0); // "VP8X"
      new DataView(vp8xChunk.buffer).setUint32(4, 10, true);
      const hasAlpha = firstChunkType === 'VP8L';
      vp8xChunk[8] = 0x08 | (hasAlpha ? 0x10 : 0x00); // EXIF + optional Alpha
      const wMinus1 = Math.max(0, dimensions.width - 1);
      const hMinus1 = Math.max(0, dimensions.height - 1);
      vp8xChunk[12] = wMinus1 & 0xff;
      vp8xChunk[13] = (wMinus1 >> 8) & 0xff;
      vp8xChunk[14] = (wMinus1 >> 16) & 0xff;
      vp8xChunk[15] = hMinus1 & 0xff;
      vp8xChunk[16] = (hMinus1 >> 8) & 0xff;
      vp8xChunk[17] = (hMinus1 >> 16) & 0xff;

      const bodyChunks = encodedBytes.slice(12);
      const totalSize = 4 + vp8xChunk.length + bodyChunks.length + exifChunk.length;
      const out = new Uint8Array(8 + totalSize);
      out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      new DataView(out.buffer).setUint32(4, totalSize, true);
      out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
      out.set(vp8xChunk, 12);
      out.set(bodyChunks, 12 + vp8xChunk.length);
      out.set(exifChunk, 12 + vp8xChunk.length + bodyChunks.length);

      return {
        blob: new Blob([out], { type: 'image/webp' }),
        preserved: true,
        gpsStripped,
      };
    }
  }

  return { blob: encodedBlob, preserved: false, gpsStripped };
}
