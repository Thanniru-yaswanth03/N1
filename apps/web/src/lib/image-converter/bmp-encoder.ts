/**
 * Verified Windows Bitmap (BMP) Binary Encoder.
 * Supports 24-bit BGR (opaque) and 32-bit BGRA (BITMAPV4HEADER with alpha masks).
 * Always sets BITMAPFILEHEADER + bottom-up 4-byte aligned scanlines per Microsoft BMP spec.
 */

function rgbaHasNonOpaqueAlpha(rgba: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] !== 255) return true;
  }
  return false;
}

export function encodeRgbaToBmpBytes(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  preserveAlpha = true
): Uint8Array {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new Error(`Invalid BMP dimensions: ${width}x${height}`);
  }
  if (rgba.length < width * height * 4) {
    throw new Error('Insufficient RGBA pixel data for BMP encoding');
  }

  const useAlpha = preserveAlpha && rgbaHasNonOpaqueAlpha(rgba);
  const bytesPerPixel = useAlpha ? 4 : 3;
  const dibHeaderSize = useAlpha ? 108 : 40; // BITMAPV4HEADER vs BITMAPINFOHEADER
  const pixelOffset = 14 + dibHeaderSize;

  // Row stride padded to 4-byte boundary
  const rowStride = useAlpha ? width * 4 : (width * 3 + 3) & ~3;
  const pixelDataSize = rowStride * height;
  const fileSize = pixelOffset + pixelDataSize;

  const out = new Uint8Array(fileSize);
  const view = new DataView(out.buffer);

  // ── BITMAPFILEHEADER (14 bytes) ──
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true); // bfReserved1
  view.setUint16(8, 0, true); // bfReserved2
  view.setUint32(10, pixelOffset, true);

  // ── DIB Header (40 or 108 bytes) ──
  view.setUint32(14, dibHeaderSize, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positive = bottom-up scanlines
  view.setUint16(26, 1, true); // biPlanes = 1
  view.setUint16(28, useAlpha ? 32 : 24, true); // biBitCount
  view.setUint32(30, useAlpha ? 3 : 0, true); // BI_BITFIELDS (3) or BI_RGB (0)
  view.setUint32(34, pixelDataSize, true); // biSizeImage
  view.setInt32(38, 2835, true); // biXPelsPerMeter (~72 DPI)
  view.setInt32(42, 2835, true); // biYPelsPerMeter (~72 DPI)
  view.setUint32(46, 0, true); // biClrUsed
  view.setUint32(50, 0, true); // biClrImportant

  if (useAlpha) {
    // BITMAPV4HEADER color channel masks (BGRA little-endian: B=0xFF, G=0xFF00, R=0xFF0000, A=0xFF000000)
    view.setUint32(54, 0x00ff0000, true); // bV4RedMask
    view.setUint32(58, 0x0000ff00, true); // bV4GreenMask
    view.setUint32(62, 0x000000ff, true); // bV4BlueMask
    view.setUint32(66, 0xff000000, true); // bV4AlphaMask
    view.setUint32(70, 0x73524742, true); // bV4CSType = 'sRGB'
  }

  // Write pixel scanlines bottom-up
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = pixelOffset + y * rowStride;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * bytesPerPixel;
      out[di] = rgba[si + 2] ?? 0; // B
      out[di + 1] = rgba[si + 1] ?? 0; // G
      out[di + 2] = rgba[si] ?? 0; // R
      if (useAlpha) {
        out[di + 3] = rgba[si + 3] ?? 255; // A
      }
    }
  }

  return out;
}

export function encodeRgbaToBmpBlob(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  preserveAlpha = true
): Blob {
  const bytes = encodeRgbaToBmpBytes(rgba, width, height, preserveAlpha);
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return new Blob([buf], { type: 'image/bmp' });
}
