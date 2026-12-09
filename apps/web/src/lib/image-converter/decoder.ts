import { InputImageFormat } from './types';

export interface DecodedRasterResult {
  bitmap?: ImageBitmap;
  imageData?: ImageData;
  width: number;
  height: number;
  /** EXIF/TIFF orientation 1..8 if NOT yet applied to pixels (e.g. UTIF2 raw pixels) */
  pendingOrientation: number;
  decodeMethod: string;
}

/**
 * Decodes raster images (HEIC, HEIF, TIFF, JPG, JPEG, PNG, WebP, BMP, AVIF, GIF)
 * into ImageBitmap or ImageData cleanly, lazy-loading heavy decoders only when required.
 */
export async function decodeImageFile(params: {
  blob: Blob;
  format: InputImageFormat;
  nativeHeicSupported?: boolean;
  onRequestMainThreadHeic?: (blob: Blob) => Promise<ImageBitmap>;
}): Promise<DecodedRasterResult> {
  const { blob, format, nativeHeicSupported = false, onRequestMainThreadHeic } = params;

  // 1. TIFF decoding via UTIF2 (MIT, pure JS — works in Chrome, Firefox, Edge, Safari, Workers)
  if (format === 'tiff') {
    const UTIF = await import('utif2');
    const buffer = await blob.arrayBuffer();
    const ifds = UTIF.decode(buffer);
    if (!ifds || ifds.length === 0) {
      throw new Error('TIFF file contains no readable image file directories (IFDs).');
    }
    const primaryIfd = ifds[0]!;
    UTIF.decodeImage(buffer, primaryIfd);
    const rgba = UTIF.toRGBA8(primaryIfd);
    const width = primaryIfd.width;
    const height = primaryIfd.height;
    if (!width || !height || rgba.length < width * height * 4) {
      throw new Error('Failed to decode TIFF raster image data.');
    }

    const rawOrientationArr = primaryIfd['t274'];
    const pendingOrientation =
      Array.isArray(rawOrientationArr) && typeof rawOrientationArr[0] === 'number'
        ? rawOrientationArr[0]
        : 1;

    const clamped = new Uint8ClampedArray(rgba.length);
    clamped.set(rgba);
    const imageData = new ImageData(clamped, width, height);

    if (typeof createImageBitmap !== 'undefined') {
      const bitmap = await createImageBitmap(imageData);
      return {
        bitmap,
        width,
        height,
        pendingOrientation,
        decodeMethod: 'utif2-wasm-free',
      };
    }

    return {
      imageData,
      width,
      height,
      pendingOrientation,
      decodeMethod: 'utif2-imagedata',
    };
  }

  // 2. HEIC / HEIF decoding: Native ImageIO (Safari) first, then lazy libheif (heic-to/csp)
  if (format === 'heic' || format === 'heif') {
    if (nativeHeicSupported && typeof createImageBitmap !== 'undefined') {
      try {
        const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        return {
          bitmap,
          width: bitmap.width,
          height: bitmap.height,
          pendingOrientation: 1,
          decodeMethod: 'native-createImageBitmap',
        };
      } catch {
        // Fallback cleanly to libheif below (e.g., 10-bit/unusual HEIC variant or non-Safari)
      }
    }

    if (onRequestMainThreadHeic && typeof document === 'undefined') {
      try {
        const bitmap = await onRequestMainThreadHeic(blob);
        return {
          bitmap,
          width: bitmap.width,
          height: bitmap.height,
          pendingOrientation: 1, // libheif applies irot/imir
          decodeMethod: 'heic-to-csp-delegated',
        };
      } catch {
        // Attempt direct in-worker call below if allowed
      }
    }

    const { heicTo } = await import('heic-to/csp');
    const bitmap = await heicTo({
      blob,
      type: 'bitmap',
      options: { imageOrientation: 'from-image' },
    });

    return {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      pendingOrientation: 1, // libheif already applies irot/imir container rotation
      decodeMethod: 'heic-to-csp-libheif',
    };
  }

  // 3. Standard browser-supported codecs (JPG, JPEG, PNG, WebP, BMP, AVIF, GIF)
  if (typeof createImageBitmap !== 'undefined') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return {
        bitmap,
        width: bitmap.width,
        height: bitmap.height,
        pendingOrientation: 1,
        decodeMethod: 'createImageBitmap',
      };
    } catch (err) {
      // Fallback via HTMLImageElement on main thread for edge-case legacy BMP/GIF encodings
      if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
        const img = await loadImageViaHtmlElement(blob);
        return {
          bitmap: await createImageBitmapFromHtmlImage(img),
          width: img.naturalWidth,
          height: img.naturalHeight,
          pendingOrientation: 1,
          decodeMethod: 'html-image-fallback',
        };
      }
      throw new Error(
        `Browser failed to decode ${format.toUpperCase()} image (${
          err instanceof Error ? err.message : 'unsupported variant'
        }).`
      );
    }
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const img = await loadImageViaHtmlElement(blob);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable for decoding.');
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    canvas.width = 0;
    canvas.height = 0;
    return {
      imageData,
      width: img.naturalWidth,
      height: img.naturalHeight,
      pendingOrientation: 1,
      decodeMethod: 'html-image-canvas',
    };
  }

  throw new Error(`No available decoder for ${format.toUpperCase()} in this browser context.`);
}

async function loadImageViaHtmlElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image element could not decode file stream.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function createImageBitmapFromHtmlImage(img: HTMLImageElement): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== 'undefined') {
    return await createImageBitmap(img);
  }
  throw new Error('createImageBitmap unavailable');
}
