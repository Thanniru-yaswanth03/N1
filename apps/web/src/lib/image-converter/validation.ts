import { ConversionSettings, ImageDimensions, InputImageFormat } from './types';

export const SECURITY_LIMITS = {
  /** Absolute maximum width or height in pixels to prevent decompression bombs */
  MAX_DIMENSION_PX: 20000,
  /** Normal mode max megapixel ceiling (~100 MP) */
  MAX_MEGAPIXELS_NORMAL: 100_000_000,
  /** Low-memory mode max pixel count before downscaling warning (~48 MP) */
  MAX_MEGAPIXELS_LOW_MEMORY: 48_000_000,
  /** Max size for an AAE XML/bplist sidecar file (10 MB) */
  MAX_AAE_FILE_BYTES: 10 * 1024 * 1024,
  /** Soft warning threshold for ZIP archive size inside browser memory */
  ZIP_PART_MAX_BYTES: 350 * 1024 * 1024,
} as const;

export const CONVERTIBLE_INPUT_FORMATS: ReadonlySet<InputImageFormat> = new Set([
  'heic',
  'heif',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'bmp',
  'avif',
  'tiff',
  'gif',
]);

export function isConvertibleImageFormat(format: InputImageFormat): boolean {
  return CONVERTIBLE_INPUT_FORMATS.has(format);
}

/**
 * Validates decoded or declared image dimensions to guard against memory exhaustion / canvas crashes.
 */
export function validateDimensionsSafety(
  dims: ImageDimensions,
  lowMemoryMode: boolean
): { valid: boolean; reason?: string; scaleFactorToSafe?: number } {
  const { width, height } = dims;

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return {
      valid: false,
      reason: `Invalid image dimensions (${width} × ${height}). File header or stream may be corrupted.`,
    };
  }

  if (width > SECURITY_LIMITS.MAX_DIMENSION_PX || height > SECURITY_LIMITS.MAX_DIMENSION_PX) {
    return {
      valid: false,
      reason: `Image dimension (${width} × ${height} px) exceeds safe browser canvas limit (${SECURITY_LIMITS.MAX_DIMENSION_PX} px max per edge).`,
    };
  }

  const totalPixels = width * height;
  const maxPixels = lowMemoryMode
    ? SECURITY_LIMITS.MAX_MEGAPIXELS_LOW_MEMORY
    : SECURITY_LIMITS.MAX_MEGAPIXELS_NORMAL;

  if (totalPixels > maxPixels) {
    const scaleFactorToSafe = Math.sqrt(maxPixels / totalPixels);
    return {
      valid: false,
      reason: `Image pixel area (${(totalPixels / 1_000_000).toFixed(1)} MP) exceeds ${
        lowMemoryMode ? 'Low-Memory Mode' : 'browser canvas'
      } safe threshold (${Math.round(maxPixels / 1_000_000)} MP). Resize output or disable oversize files.`,
      scaleFactorToSafe,
    };
  }

  return { valid: true };
}

/**
 * Validates target output dimensions computed from user resize settings.
 */
export function computeTargetDimensions(
  source: ImageDimensions,
  settings: ConversionSettings
): ImageDimensions {
  const rotated = settings.rotation === 90 || settings.rotation === 270;
  const orientedW = rotated ? source.height : source.width;
  const orientedH = rotated ? source.width : source.height;

  if (settings.resizeMode === 'original') {
    return { width: Math.max(1, Math.round(orientedW)), height: Math.max(1, Math.round(orientedH)) };
  }

  if (settings.resizeMode === 'percentage') {
    const pct = Math.max(1, Math.min(500, settings.scalePercent || 100)) / 100;
    return {
      width: Math.max(1, Math.min(SECURITY_LIMITS.MAX_DIMENSION_PX, Math.round(orientedW * pct))),
      height: Math.max(1, Math.min(SECURITY_LIMITS.MAX_DIMENSION_PX, Math.round(orientedH * pct))),
    };
  }

  // Custom width/height
  const reqW = Math.max(1, Math.min(SECURITY_LIMITS.MAX_DIMENSION_PX, Math.round(settings.targetWidth || orientedW)));
  const reqH = Math.max(1, Math.min(SECURITY_LIMITS.MAX_DIMENSION_PX, Math.round(settings.targetHeight || orientedH)));

  if (!settings.maintainAspectRatio || settings.fitMode === 'stretch') {
    return { width: reqW, height: reqH };
  }

  if (settings.fitMode === 'fit-within') {
    const ratio = Math.min(reqW / orientedW, reqH / orientedH);
    return {
      width: Math.max(1, Math.round(orientedW * ratio)),
      height: Math.max(1, Math.round(orientedH * ratio)),
    };
  }

  // For 'contain' or 'cover', the output canvas takes the requested box dimensions
  return { width: reqW, height: reqH };
}

/**
 * Validates custom hex background matte color, returning a safe normalized #RRGGBB string.
 */
export function sanitizeHexColor(input: string, fallback = '#FFFFFF'): string {
  const trimmed = (input || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

/**
 * Strips reserved OS filename characters and ASCII control bytes cleanly without control regexes.
 */
export function sanitizeFilenameSegment(input: string, fallback = ''): string {
  const reserved = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
  let cleaned = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const ch = input[i]!;
    if (code < 32 || reserved.has(ch)) {
      cleaned += '_';
    } else {
      cleaned += ch;
    }
  }
  const trimmed = cleaned.trim();
  return trimmed || fallback;
}
