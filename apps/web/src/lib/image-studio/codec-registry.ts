import {
  detectBrowserCapabilities,
  formatSupportsLossyQuality,
  formatSupportsMetadataEmbedding,
  formatSupportsTransparency,
  getOutputMimeType,
} from '../image-converter/capabilities';
import type {
  CodecCapabilityMatrix,
  DecoderCapability,
  EncoderCapability,
  ImageFormat,
  StudioOutputFormat,
} from './types';

export interface SvgSafetyResult {
  safe: boolean;
  reason?: string;
  sanitizedText?: string;
}

/**
 * Inspects untrusted SVG text before safe <img>/<canvas> rasterization.
 * Never injects SVG markup into the active DOM.
 * Blocks scripts, inline event handlers, foreignObject HTML embeds, and external network href/url refs.
 */
export function validateSvgSafety(rawSvgText: string): SvgSafetyResult {
  if (!rawSvgText || rawSvgText.length > 4 * 1024 * 1024) {
    return { safe: false, reason: 'SVG file is empty or exceeds 4 MB safety ceiling.' };
  }

  const trimmed = rawSvgText.trim();
  if (!/<svg[\s>]/i.test(trimmed)) {
    return { safe: false, reason: 'Missing root <svg> element.' };
  }

  if (/<!DOCTYPE|<!ENTITY/i.test(trimmed)) {
    return { safe: false, reason: 'Blocked DOCTYPE / XML ENTITY declaration (XXE prevention).' };
  }

  if (/<script[\s>]/i.test(trimmed)) {
    return { safe: false, reason: 'Blocked embedded <script> element inside SVG.' };
  }

  if (/<foreignObject[\s>]/i.test(trimmed)) {
    return { safe: false, reason: 'Blocked <foreignObject> inside untrusted SVG.' };
  }

  if (/\son[a-z]+\s*=/i.test(trimmed)) {
    return { safe: false, reason: 'Blocked inline DOM event handler attribute inside SVG.' };
  }

  if (/javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i.test(trimmed)) {
    return { safe: false, reason: 'Blocked executable URI scheme inside SVG.' };
  }

  if (/(?:href|xlink:href|src)\s*=\s*["']\s*https?:\/\//i.test(trimmed) || /url\(\s*["']?\s*https?:\/\//i.test(trimmed)) {
    return {
      safe: false,
      reason: 'Blocked external HTTP/HTTPS network reference inside untrusted SVG.',
    };
  }

  return { safe: true, sanitizedText: trimmed };
}

export async function probeCodecCapabilityMatrix(
  forceRefresh = false
): Promise<CodecCapabilityMatrix> {
  const caps = await detectBrowserCapabilities(forceRefresh);

  const decoders: Record<ImageFormat, DecoderCapability> = {
    jpg: {
      format: 'jpg',
      label: 'JPEG',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: false,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Native hardware/browser JPEG decoder with EXIF orientation support.',
    },
    jpeg: {
      format: 'jpeg',
      label: 'JPEG (.jpeg)',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: false,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Native browser JPEG decoder.',
    },
    png: {
      format: 'png',
      label: 'PNG',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: true,
      animationPolicy: 'first-frame-only',
      notes: 'Lossless alpha PNG. APNG inputs decode Frame 1 only.',
    },
    webp: {
      format: 'webp',
      label: 'WebP',
      supported: caps.nativeDecoders.webp,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: true,
      animationPolicy: 'first-frame-only',
      notes: 'Animated WebP decodes Frame 1 reliably.',
    },
    heic: {
      format: 'heic',
      label: 'HEIC (Apple)',
      supported: true,
      mechanism: caps.nativeDecoders.heic ? 'native-bitmap' : 'libheif-wasm',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: caps.nativeDecoders.heic
        ? 'Native Apple ImageIO with libheif fallback.'
        : 'Decoded locally via bundled lazy libheif WASM/JS (8-bit sRGB Canvas output).',
    },
    heif: {
      format: 'heif',
      label: 'HEIF',
      supported: true,
      mechanism: caps.nativeDecoders.heic ? 'native-bitmap' : 'libheif-wasm',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Decoded locally via lazy libheif WASM/JS when native decode is unavailable.',
    },
    avif: {
      format: 'avif',
      label: 'AVIF',
      supported: caps.nativeDecoders.avif,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: caps.nativeDecoders.avif
        ? 'Browser native AVIF decoding active.'
        : 'AVIF decode unavailable on this browser.',
    },
    tiff: {
      format: 'tiff',
      label: 'TIFF',
      supported: true,
      mechanism: 'utif2-js',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Pure-JS UTIF2 IFD & LZW/PackBits decoder (8-bit RGBA pipeline).',
    },
    bmp: {
      format: 'bmp',
      label: 'BMP',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Native Windows bitmap decoder.',
    },
    gif: {
      format: 'gif',
      label: 'GIF',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: true,
      animationPolicy: 'first-frame-only',
      notes: 'Decodes Frame 1 cleanly; animated multi-frame export is not synthesized.',
    },
    ico: {
      format: 'ico',
      label: 'ICO',
      supported: caps.createImageBitmapSupported || caps.canvasSupported,
      mechanism: 'native-bitmap',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Windows Icon resource.',
    },
    svg: {
      format: 'svg',
      label: 'SVG (Rasterize)',
      supported: typeof Blob !== 'undefined' && typeof Image !== 'undefined',
      mechanism: 'svg-sandboxed-raster',
      supportsTransparency: true,
      supportsAnimation: false,
      animationPolicy: 'static-only',
      notes: 'Security-scanned SVG rasterized inside isolated Blob URL (no DOM injection, external URLs blocked).',
    },
  };

  const buildCanvasEncoder = (
    fmt: Exclude<StudioOutputFormat, 'bmp' | 'ico'>,
    label: string,
    notes: string
  ): EncoderCapability => {
    const meta = formatSupportsMetadataEmbedding(fmt);
    return {
      format: fmt,
      mimeType: getOutputMimeType(fmt),
      label,
      extension: fmt,
      supported: caps.encoders[fmt],
      mechanism: 'native-canvas',
      supportsLossyQuality: formatSupportsLossyQuality(fmt),
      supportsTransparency: formatSupportsTransparency(fmt),
      supportsMetadataEmbedding: meta.supported,
      metadataNote: meta.reason,
      notes,
    };
  };

  const encoders: Record<StudioOutputFormat, EncoderCapability> = {
    jpg: buildCanvasEncoder('jpg', 'JPG', 'Universal lossy photo encoder (flattens alpha onto matte).'),
    jpeg: buildCanvasEncoder('jpeg', 'JPEG', 'Standard .jpeg extension lossy encoder.'),
    png: buildCanvasEncoder('png', 'PNG', 'Lossless RGBA encoder (ignores lossy quality slider).'),
    webp: buildCanvasEncoder('webp', 'WebP', 'Compact modern web encoder supporting alpha & quality.'),
    avif: buildCanvasEncoder(
      'avif',
      'AVIF',
      caps.encoders.avif
        ? 'Native browser Canvas AVIF encoder verified.'
        : 'Unavailable: browser Canvas falls back to PNG instead of real AVIF.'
    ),
    bmp: {
      format: 'bmp',
      mimeType: 'image/bmp',
      label: 'BMP',
      extension: 'bmp',
      supported: true,
      mechanism: 'bmp-encoder-ts',
      supportsLossyQuality: false,
      supportsTransparency: true,
      supportsMetadataEmbedding: false,
      metadataNote: 'BMP container carries zero EXIF/XMP metadata.',
      notes: 'Verified 24/32-bit uncompressed Windows Bitmap encoder in pure TS.',
    },
    ico: {
      format: 'ico',
      mimeType: 'image/x-icon',
      label: 'ICO',
      extension: 'ico',
      supported: caps.encoders.png,
      mechanism: 'ico-png-ts',
      supportsLossyQuality: false,
      supportsTransparency: true,
      supportsMetadataEmbedding: false,
      metadataNote: 'Windows ICO favicon container (auto-fitted <= 256×256) contains no EXIF metadata.',
      notes: 'PNG-in-ICO container (automatically fits larger inputs cleanly to 256×256 max icon edge).',
    },
  };

  return {
    decoders,
    encoders,
    probedAtIso: new Date().toISOString(),
    lowMemoryRecommended: caps.recommendedLowMemoryMode,
    recommendedConcurrency: caps.recommendedConcurrency,
    opfsSupported: caps.opfsSupported,
    fileSystemAccessSupported: caps.fileSystemAccessSupported,
    directoryUploadSupported: caps.directoryUploadSupported,
    hardwareConcurrency: caps.hardwareConcurrency,
    deviceMemoryGB: caps.deviceMemoryGB,
  };
}
