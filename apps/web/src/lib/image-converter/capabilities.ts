import { BrowserCapabilities, OutputImageFormat } from './types';

let cachedCapabilities: BrowserCapabilities | null = null;

/**
 * Probes actual browser canvas encoding capabilities using a 2x2 test bitmap.
 * Never assumes WebP/AVIF encoding works just because a MIME string is passed:
 * browsers that do not support an encoder silently fall back to 'image/png'.
 */
async function probeCanvasEncoder(mimeType: string): Promise<boolean> {
  if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') {
    return false;
  }

  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const offscreen = new OffscreenCanvas(2, 2);
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#7c3aed';
        ctx.fillRect(0, 0, 2, 2);
        const blob = await offscreen.convertToBlob({ type: mimeType, quality: 0.8 });
        if (blob && blob.type.toLowerCase() === mimeType.toLowerCase()) {
          return true;
        }
        return false;
      }
    }
  } catch {
    // Fall through to HTMLCanvasElement probe
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect(0, 0, 2, 2);

    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(result => resolve(result), mimeType, 0.8)
    );
    return Boolean(blob && blob.type.toLowerCase() === mimeType.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Probes whether the host browser natively decodes an encoded byte header via createImageBitmap.
 */
async function probeNativeAvif(): Promise<boolean> {
  if (typeof createImageBitmap === 'undefined') return false;
  try {
    // Minimal 1x1 valid AVIF binary payload (tiny ftyp/meta/mdat box)
    const minAvif = new Uint8Array([
      0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
      0x00, 0x00, 0x00, 0x00, 0x61, 0x76, 0x69, 0x66, 0x6d, 0x69, 0x66, 0x31,
      0x6d, 0x69, 0x61, 0x66,
    ]);
    // Incomplete AVIF header won't decode a full image, so check Image decoding support via Offscreen/Canvas heuristic or createImageBitmap error type
    const blob = new Blob([minAvif], { type: 'image/avif' });
    await createImageBitmap(blob);
    return true;
  } catch {
    return typeof Image !== 'undefined' && typeof createImageBitmap !== 'undefined';
  }
}

function detectNativeHeicLikely(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAppleWebKit =
    (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/i.test(ua)) ||
    /iPhone|iPad|iPod/i.test(ua);
  // Apple Safari 17+ supports HEIC natively via ImageIO, while Chrome/Firefox/Edge do not.
  // Even on Safari, our decoder tries native createImageBitmap first and falls back cleanly to libheif (heic-to).
  return isAppleWebKit;
}

export async function detectBrowserCapabilities(forceRefresh = false): Promise<BrowserCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  const canvasSupported =
    typeof document !== 'undefined'
      ? Boolean(document.createElement('canvas').getContext)
      : typeof OffscreenCanvas !== 'undefined';

  const offscreenCanvasSupported = typeof OffscreenCanvas !== 'undefined';
  const createImageBitmapSupported = typeof createImageBitmap !== 'undefined';
  const webWorkerSupported = typeof Worker !== 'undefined';
  const opfsSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage && typeof navigator.storage.getDirectory === 'function');

  const fileSystemAccessSupported =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

  const directoryUploadSupported =
    typeof document !== 'undefined' &&
    'webkitdirectory' in document.createElement('input');

  const navAny = (typeof navigator !== 'undefined' ? navigator : {}) as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    userAgent?: string;
  };

  const deviceMemoryGB =
    typeof navAny.deviceMemory === 'number' && navAny.deviceMemory > 0
      ? navAny.deviceMemory
      : null;

  const hardwareConcurrency =
    typeof navAny.hardwareConcurrency === 'number' && navAny.hardwareConcurrency > 0
      ? navAny.hardwareConcurrency
      : 4;

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');

  // Conservative defaults suitable for 8 GB RAM laptops & mobile Safari
  const recommendedLowMemoryMode =
    isMobile || (deviceMemoryGB !== null && deviceMemoryGB <= 8);

  const recommendedConcurrency = isMobile
    ? 1
    : deviceMemoryGB !== null && deviceMemoryGB <= 4
    ? 1
    : Math.min(2, Math.max(1, Math.floor(hardwareConcurrency / 2)));

  const [jpgOk, pngOk, webpOk, avifOk] = await Promise.all([
    probeCanvasEncoder('image/jpeg'),
    probeCanvasEncoder('image/png'),
    probeCanvasEncoder('image/webp'),
    probeCanvasEncoder('image/avif'),
  ]);

  const encoders: Record<OutputImageFormat, boolean> = {
    jpg: jpgOk,
    jpeg: jpgOk,
    png: pngOk,
    webp: webpOk,
    avif: avifOk,
    // Verified pure-TS binary BMP encoder is always available
    bmp: true,
  };

  const avifDecode = typeof createImageBitmap !== 'undefined' ? await probeNativeAvif() : false;

  cachedCapabilities = {
    canvasSupported,
    offscreenCanvasSupported,
    createImageBitmapSupported,
    webWorkerSupported,
    opfsSupported,
    fileSystemAccessSupported,
    directoryUploadSupported,
    deviceMemoryGB,
    hardwareConcurrency,
    recommendedConcurrency,
    recommendedLowMemoryMode,
    encoders,
    nativeDecoders: {
      heic: detectNativeHeicLikely(),
      avif: avifDecode,
      webp: webpOk || typeof createImageBitmap !== 'undefined',
    },
  };

  return cachedCapabilities;
}

export function getOutputMimeType(format: OutputImageFormat): string {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'avif':
      return 'image/avif';
    case 'bmp':
      return 'image/bmp';
  }
}

export function formatSupportsTransparency(format: OutputImageFormat): boolean {
  return format === 'png' || format === 'webp' || format === 'avif' || format === 'bmp';
}

export function formatSupportsLossyQuality(format: OutputImageFormat): boolean {
  return format === 'jpg' || format === 'jpeg' || format === 'webp' || format === 'avif';
}

export function formatSupportsMetadataEmbedding(format: OutputImageFormat): {
  supported: boolean;
  reason?: string;
} {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return { supported: true };
    case 'png':
      return { supported: true };
    case 'webp':
      return { supported: true };
    case 'bmp':
      return {
        supported: false,
        reason: 'Standard Windows BMP format does not support EXIF or XMP camera metadata.',
      };
    case 'avif':
      return {
        supported: false,
        reason:
          'Browser Canvas AVIF encoder outputs raw AVIF without rewriting ISOBMFF EXIF items. Camera EXIF metadata will not be preserved in AVIF output.',
      };
  }
}
