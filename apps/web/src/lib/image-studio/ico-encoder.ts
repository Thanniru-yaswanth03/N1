/**
 * Pure TypeScript ICO container encoder embedding lossless PNG payloads
 * inside a standard Windows ICONDIR + ICONDIRENTRY binary structure (00 00 01 00).
 * Maximum ICO entry dimension is 256x256 per specification (0 encodes 256).
 */
export function buildIcoFromPngBytes(pngBytes: Uint8Array, width: number, height: number): Blob {
  if (pngBytes.byteLength < 8 || width <= 0 || height <= 0 || width > 256 || height > 256) {
    throw new Error(
      `ICO dimensions must be between 1×1 and 256×256 pixels (received ${width}×${height}).`
    );
  }

  // Verify PNG header bytes (89 50 4E 47)
  if (
    pngBytes[0] !== 0x89 ||
    pngBytes[1] !== 0x50 ||
    pngBytes[2] !== 0x4e ||
    pngBytes[3] !== 0x47
  ) {
    throw new Error('ICO encoder requires a valid PNG image stream.');
  }

  const headerSize = 6;
  const entrySize = 16;
  const totalBytes = headerSize + entrySize + pngBytes.byteLength;
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // Reserved = 0
  view.setUint16(2, 1, true); // Type = 1 (ICO)
  view.setUint16(4, 1, true); // Count = 1 image entry

  // ICONDIRENTRY
  out[6] = width === 256 ? 0 : width;
  out[7] = height === 256 ? 0 : height;
  out[8] = 0; // Color count (0 for >= 8bpp)
  out[9] = 0; // Reserved
  view.setUint16(10, 1, true); // Color planes
  view.setUint16(12, 32, true); // Bits per pixel
  view.setUint32(14, pngBytes.byteLength, true); // Byte size of image data
  view.setUint32(18, headerSize + entrySize, true); // Offset of image data

  out.set(pngBytes, headerSize + entrySize);
  return new Blob([out], { type: 'image/x-icon' });
}
