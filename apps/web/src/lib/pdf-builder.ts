import { PDFDocument, PageSizes } from 'pdf-lib';

export type PdfPageSizeOption = 'fit' | 'a4' | 'letter';
export type PdfOrientationOption = 'auto' | 'portrait' | 'landscape';

export interface PdfImageInput {
  bytes: Uint8Array;
  mimeType?: string;
  name?: string;
}

export interface PdfBuildOptions {
  pageSize: PdfPageSizeOption;
  orientation: PdfOrientationOption;
  marginPt?: number;
}

function detectEmbeddedFormat(bytes: Uint8Array, mimeType?: string): 'jpg' | 'png' | 'unsupported' {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') return 'jpg';
  if (mimeType === 'image/png') return 'png';
  return 'unsupported';
}

function resolvePageDimensions(
  imgWidth: number,
  imgHeight: number,
  pageSize: PdfPageSizeOption,
  orientation: PdfOrientationOption
): [number, number] {
  if (pageSize === 'fit') {
    const safeW = Math.max(1, imgWidth);
    const safeH = Math.max(1, imgHeight);
    if (orientation === 'portrait' && safeW > safeH) {
      return [safeH, safeW];
    }
    if (orientation === 'landscape' && safeH > safeW) {
      return [safeH, safeW];
    }
    return [safeW, safeH];
  }

  const base: readonly [number, number] =
    pageSize === 'letter' ? PageSizes.Letter : PageSizes.A4;
  const shortSide = Math.min(base[0], base[1]);
  const longSide = Math.max(base[0], base[1]);

  if (orientation === 'landscape') {
    return [longSide, shortSide];
  }
  if (orientation === 'portrait') {
    return [shortSide, longSide];
  }
  // Auto orientation chooses landscape for wide images, portrait otherwise
  return imgWidth > imgHeight ? [longSide, shortSide] : [shortSide, longSide];
}

/**
 * Generates a standards-compliant multi-page PDF document preserving each image's real
 * pixel resolution, aspect ratio, orientation, and embedded XObject bounds.
 */
export async function buildPdfFromImages(
  inputs: PdfImageInput[],
  options: PdfBuildOptions = { pageSize: 'fit', orientation: 'auto', marginPt: 0 }
): Promise<Uint8Array> {
  if (inputs.length === 0) {
    throw new Error('At least one valid image is required to generate a PDF.');
  }

  const doc = await PDFDocument.create();
  doc.setCreator('N1 Study & File Utility');
  doc.setProducer('N1 Client-Side PDF Builder (pdf-lib)');

  const requestedMargin =
    options.pageSize === 'fit'
      ? 0
      : Math.max(0, options.marginPt ?? 24);

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i]!;
    const fmt = detectEmbeddedFormat(item.bytes, item.mimeType);
    if (fmt === 'unsupported') {
      throw new Error(
        `Unsupported image format for "${item.name || `Page ${i + 1}`}". Expected valid JPEG or PNG bytes.`
      );
    }

    const embedded =
      fmt === 'jpg'
        ? await doc.embedJpg(item.bytes)
        : await doc.embedPng(item.bytes);

    const imgW = embedded.width;
    const imgH = embedded.height;
    if (imgW <= 0 || imgH <= 0) {
      throw new Error(`Image "${item.name || `Page ${i + 1}`}" has invalid zero dimensions.`);
    }

    const [pageW, pageH] = resolvePageDimensions(
      imgW,
      imgH,
      options.pageSize,
      options.orientation
    );

    const page = doc.addPage([pageW, pageH]);
    const availW = Math.max(1, pageW - requestedMargin * 2);
    const availH = Math.max(1, pageH - requestedMargin * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save();
}
