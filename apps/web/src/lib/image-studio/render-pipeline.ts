import { encodeRgbaToBmpBlob } from '../image-converter/bmp-encoder';
import { formatSupportsTransparency, getOutputMimeType } from '../image-converter/capabilities';
import { decodeImageFile } from '../image-converter/decoder';
import { sanitizeHexColor, validateDimensionsSafety } from '../image-converter/validation';
import { buildExperimentalAaeRenderPlan } from '../image-converter/aae-renderer';
import { buildIcoFromPngBytes } from './ico-encoder';
import { validateSvgSafety } from './codec-registry';
import { applyStudioMetadataPolicy } from './metadata';
import type { AaeParsedData, InputImageFormat } from '../image-converter/types';
import type {
  AdjustmentsConfiguration,
  CropConfiguration,
  EditRecipe,
  ImageDimensions,
  ImageFormat,
  ImageProcessingResult,
  RedactionRegion,
  ResizeConfiguration,
  StudioOutputFormat,
  WatermarkConfiguration,
} from './types';

export type WorkingCanvas = OffscreenCanvas | HTMLCanvasElement;
export type Working2DContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function createWorkingCanvas(width: number, height: number): WorkingCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  throw new Error('Neither OffscreenCanvas nor HTMLCanvasElement is available.');
}

export function getWorking2DContext(canvas: WorkingCanvas): Working2DContext {
  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context.');
  }
  return ctx as Working2DContext;
}

export function releaseWorkingCanvas(canvas: WorkingCanvas | null): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore cleanup
  }
}

export async function decodeStudioSourceToBitmap(params: {
  blob: Blob;
  format: ImageFormat;
  nativeHeicSupported?: boolean;
  onRequestMainThreadHeic?: (blob: Blob) => Promise<ImageBitmap>;
}): Promise<{ bitmap: ImageBitmap; width: number; height: number; pendingOrientation: number }> {
  const { blob, format, nativeHeicSupported = false, onRequestMainThreadHeic } = params;

  if (format === 'svg') {
    const text = await blob.text();
    const safety = validateSvgSafety(text);
    if (!safety.safe || !safety.sanitizedText) {
      throw new Error(safety.reason || 'Unsafe or invalid SVG payload rejected.');
    }
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      throw new Error('SVG rasterization requires browser Image decoder.');
    }
    const safeBlob = new Blob([safety.sanitizedText], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(safeBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Browser failed to rasterize SVG image.'));
        el.src = url;
      });
      const w = Math.max(1, Math.min(4096, img.naturalWidth || 1024));
      const h = Math.max(1, Math.min(4096, img.naturalHeight || 1024));
      const c = createWorkingCanvas(w, h);
      const ctx = getWorking2DContext(c);
      ctx.drawImage(img, 0, 0, w, h);
      const bitmap = await createImageBitmap(c);
      releaseWorkingCanvas(c);
      return { bitmap, width: w, height: h, pendingOrientation: 1 };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const decoded = await decodeImageFile({
    blob,
    format: (format === 'ico' ? 'png' : format) as InputImageFormat,
    nativeHeicSupported,
    onRequestMainThreadHeic,
  });

  if (decoded.bitmap) {
    return {
      bitmap: decoded.bitmap,
      width: decoded.width,
      height: decoded.height,
      pendingOrientation: decoded.pendingOrientation,
    };
  }

  if (decoded.imageData) {
    const bitmap = await createImageBitmap(decoded.imageData);
    return {
      bitmap,
      width: decoded.width,
      height: decoded.height,
      pendingOrientation: decoded.pendingOrientation,
    };
  }

  throw new Error('Image decoder did not yield pixel data.');
}

export function computeCropPixelRect(
  sourceWidth: number,
  sourceHeight: number,
  crop: CropConfiguration
): { sx: number; sy: number; sw: number; sh: number; rotRad: number; outW: number; outH: number } {
  const normX = Math.max(0, Math.min(0.95, crop.enabled ? crop.x : 0));
  const normY = Math.max(0, Math.min(0.95, crop.enabled ? crop.y : 0));
  const normW = Math.max(0.02, Math.min(1 - normX, crop.enabled ? crop.width : 1));
  const normH = Math.max(0.02, Math.min(1 - normY, crop.enabled ? crop.height : 1));

  const sx = Math.max(0, Math.floor(normX * sourceWidth));
  const sy = Math.max(0, Math.floor(normY * sourceHeight));
  const sw = Math.max(1, Math.min(sourceWidth - sx, Math.round(normW * sourceWidth)));
  const sh = Math.max(1, Math.min(sourceHeight - sy, Math.round(normH * sourceHeight)));

  const totalDeg = crop.rotateDeg + (crop.straightenDeg || 0);
  const rotRad = (totalDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rotRad));
  const absSin = Math.abs(Math.sin(rotRad));
  const outW = Math.max(1, Math.round(sw * absCos + sh * absSin));
  const outH = Math.max(1, Math.round(sw * absSin + sh * absCos));

  return { sx, sy, sw, sh, rotRad, outW, outH };
}

export function computeStudioResizeDimensions(
  currentW: number,
  currentH: number,
  resize: ResizeConfiguration,
  outputFormat: StudioOutputFormat
): {
  canvasW: number;
  canvasH: number;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
} {
  let targetW = currentW;
  let targetH = currentH;

  if (resize.enabled && resize.mode !== 'original') {
    const reqW = Math.max(1, Math.round(resize.width ?? currentW));
    const reqH = Math.max(1, Math.round(resize.height ?? currentH));
    const reqEdge = Math.max(1, Math.round(resize.maxEdge ?? 1920));

    switch (resize.mode) {
      case 'percentage': {
        const scale = Math.max(1, Math.min(400, resize.percentage ?? 100)) / 100;
        const effective = resize.preventUpscaling ? Math.min(1, scale) : scale;
        targetW = Math.max(1, Math.round(currentW * effective));
        targetH = Math.max(1, Math.round(currentH * effective));
        break;
      }
      case 'long-edge': {
        const long = Math.max(currentW, currentH);
        if (long > reqEdge || !resize.preventUpscaling) {
          const factor = reqEdge / long;
          targetW = Math.max(1, Math.round(currentW * factor));
          targetH = Math.max(1, Math.round(currentH * factor));
        }
        break;
      }
      case 'short-edge': {
        const short = Math.min(currentW, currentH);
        if (short > reqEdge || !resize.preventUpscaling) {
          const factor = reqEdge / short;
          targetW = Math.max(1, Math.round(currentW * factor));
          targetH = Math.max(1, Math.round(currentH * factor));
        }
        break;
      }
      case 'fit-bounds': {
        const factor = Math.min(reqW / currentW, reqH / currentH);
        const clamped = resize.preventUpscaling ? Math.min(1, factor) : factor;
        targetW = Math.max(1, Math.round(currentW * clamped));
        targetH = Math.max(1, Math.round(currentH * clamped));
        break;
      }
      case 'dimensions': {
        if (resize.padToExactDimensions) {
          const canvasW = reqW;
          const canvasH = reqH;
          const factor = Math.min(canvasW / currentW, canvasH / currentH);
          const drawFactor = resize.preventUpscaling ? Math.min(1, factor) : factor;
          const drawW = Math.max(1, Math.round(currentW * drawFactor));
          const drawH = Math.max(1, Math.round(currentH * drawFactor));
          const drawX = Math.floor((canvasW - drawW) / 2);
          const drawY = Math.floor((canvasH - drawH) / 2);
          return applyIcoMaxConstraint(canvasW, canvasH, drawX, drawY, drawW, drawH, outputFormat);
        }
        if (resize.maintainAspectRatio) {
          const factor = Math.min(reqW / currentW, reqH / currentH);
          const clamped = resize.preventUpscaling ? Math.min(1, factor) : factor;
          targetW = Math.max(1, Math.round(currentW * clamped));
          targetH = Math.max(1, Math.round(currentH * clamped));
        } else {
          targetW = resize.preventUpscaling ? Math.min(currentW, reqW) : reqW;
          targetH = resize.preventUpscaling ? Math.min(currentH, reqH) : reqH;
        }
        break;
      }
    }
  }

  return applyIcoMaxConstraint(targetW, targetH, 0, 0, targetW, targetH, outputFormat);
}

function applyIcoMaxConstraint(
  canvasW: number,
  canvasH: number,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  outputFormat: StudioOutputFormat
) {
  if (outputFormat === 'ico' && (canvasW > 256 || canvasH > 256)) {
    const scale = Math.min(256 / canvasW, 256 / canvasH);
    const outW = Math.max(1, Math.round(canvasW * scale));
    const outH = Math.max(1, Math.round(canvasH * scale));
    return {
      canvasW: outW,
      canvasH: outH,
      drawX: Math.round(drawX * scale),
      drawY: Math.round(drawY * scale),
      drawW: Math.max(1, Math.round(drawW * scale)),
      drawH: Math.max(1, Math.round(drawH * scale)),
    };
  }
  return { canvasW, canvasH, drawX, drawY, drawW, drawH };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

/**
 * Applies explicit mathematical pixel adjustments cleanly to an RGBA ImageData buffer.
 */
export function applyPixelAdjustments(imageData: ImageData, adj: AdjustmentsConfiguration): void {
  if (!adj.enabled) return;
  const { data, width, height } = imageData;

  const exposureMul = Math.pow(2, adj.exposure / 50);
  const brightOffset = (adj.brightness / 100) * 90;
  const contrastFactor =
    adj.contrast === 0 ? 1 : (259 * ((adj.contrast / 100) * 255 + 255)) / (255 * (259 - (adj.contrast / 100) * 255));
  const gammaInv = 1 / Math.max(0.25, Math.min(2.5, adj.gamma || 1));
  const satMul = 1 + adj.saturation / 100;
  const warmthShift = (adj.warmth / 100) * 32;
  const shadowLift = (adj.shadows / 100) * 45;
  const highlightPull = (adj.highlights / 100) * 45;
  const vibranceAmt = adj.vibrance / 100;

  // Build gamma + exposure + contrast + brightness 256-entry LUT for neutral channel scaling
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let v = i * exposureMul + brightOffset;
    v = contrastFactor * (v - 128) + 128;
    v = Math.pow(Math.max(0, v) / 255, gammaInv) * 255;
    lut[i] = clampByte(v);
  }

  for (let i = 0; i < data.length; i += 4) {
    let r = lut[data[i]!]!;
    let g = lut[data[i + 1]!]!;
    let b = lut[data[i + 2]!]!;

    // Warmth shift
    if (warmthShift !== 0) {
      r += warmthShift;
      b -= warmthShift;
    }

    // Shadows / Highlights curve
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (shadowLift !== 0 && lum < 128) {
      const weight = (128 - lum) / 128;
      const delta = shadowLift * weight;
      r += delta;
      g += delta;
      b += delta;
    }
    if (highlightPull !== 0 && lum > 128) {
      const weight = (lum - 128) / 127;
      const delta = highlightPull * weight;
      r += delta;
      g += delta;
      b += delta;
    }

    // Saturation & Vibrance
    if (satMul !== 1 || vibranceAmt !== 0) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const currentSat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const effectiveSat = satMul + vibranceAmt * (1 - currentSat);
      r = gray + (r - gray) * effectiveSat;
      g = gray + (g - gray) * effectiveSat;
      b = gray + (b - gray) * effectiveSat;
    }

    if (adj.grayscale) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = gray;
      g = gray;
      b = gray;
    }

    if (adj.sepia) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = sr;
      g = sg;
      b = sb;
    }

    if (adj.invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }

  // Optional sharpen (3x3 unsharp kernel)
  if (adj.sharpen > 0 && width > 2 && height > 2) {
    const strength = (adj.sharpen / 100) * 1.4;
    const copy = new Uint8ClampedArray(data);
    const rowStride = width * 4;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * rowStride + x * 4;
        for (let ch = 0; ch < 3; ch++) {
          const center = copy[idx + ch]!;
          const avg =
            (copy[idx - 4 + ch]! +
              copy[idx + 4 + ch]! +
              copy[idx - rowStride + ch]! +
              copy[idx + rowStride + ch]!) *
            0.25;
          data[idx + ch] = clampByte(center + (center - avg) * strength);
        }
      }
    }
  }

  // Separable fast box blur
  if (adj.blur > 0 && width > 2 && height > 2) {
    const radius = Math.max(1, Math.min(12, Math.round(adj.blur)));
    boxBlurRgba(data, width, height, radius);
  }
}

function boxBlurRgba(data: Uint8ClampedArray, width: number, height: number, radius: number): void {
  const tmp = new Uint8ClampedArray(data.length);
  const diam = radius * 2 + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.max(0, Math.min(width - 1, x + k));
        const idx = (y * width + sx) * 4;
        r += data[idx]!;
        g += data[idx + 1]!;
        b += data[idx + 2]!;
      }
      const outIdx = (y * width + x) * 4;
      tmp[outIdx] = (r / diam) | 0;
      tmp[outIdx + 1] = (g / diam) | 0;
      tmp[outIdx + 2] = (b / diam) | 0;
      tmp[outIdx + 3] = data[outIdx + 3]!;
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.max(0, Math.min(height - 1, y + k));
        const idx = (sy * width + x) * 4;
        r += tmp[idx]!;
        g += tmp[idx + 1]!;
        b += tmp[idx + 2]!;
      }
      const outIdx = (y * width + x) * 4;
      data[outIdx] = (r / diam) | 0;
      data[outIdx + 1] = (g / diam) | 0;
      data[outIdx + 2] = (b / diam) | 0;
    }
  }
}

/**
 * Burns redaction regions directly onto output pixels.
 * For opaque solid redaction, also overwrites region alpha cleanly to 255
 * so transparent-channel extraction cannot leak original shapes.
 */
export function applyRedactionRegions(
  ctx: Working2DContext,
  canvasW: number,
  canvasH: number,
  regions: RedactionRegion[]
): number {
  let count = 0;
  for (const reg of regions) {
    const rx = Math.max(0, Math.floor(reg.x * canvasW));
    const ry = Math.max(0, Math.floor(reg.y * canvasH));
    const rw = Math.max(1, Math.min(canvasW - rx, Math.round(reg.width * canvasW)));
    const rh = Math.max(1, Math.min(canvasH - ry, Math.round(reg.height * canvasH)));
    if (rw <= 0 || rh <= 0) continue;
    count++;

    if (reg.mode === 'solid') {
      const hex = sanitizeHexColor(reg.color || '#000000', '#000000');
      const rCol = parseInt(hex.slice(1, 3), 16);
      const gCol = parseInt(hex.slice(3, 5), 16);
      const bCol = parseInt(hex.slice(5, 7), 16);
      const patch = ctx.createImageData(rw, rh);
      for (let i = 0; i < patch.data.length; i += 4) {
        patch.data[i] = rCol;
        patch.data[i + 1] = gCol;
        patch.data[i + 2] = bCol;
        patch.data[i + 3] = 255; // Overwrite alpha explicitly
      }
      ctx.putImageData(patch, rx, ry);
    } else if (reg.mode === 'pixelate') {
      const patch = ctx.getImageData(rx, ry, rw, rh);
      const block = Math.max(6, Math.min(48, Math.round(reg.blockSize ?? Math.max(rw, rh) / 10)));
      for (let by = 0; by < rh; by += block) {
        for (let bx = 0; bx < rw; bx += block) {
          const sx = Math.min(rw - 1, bx + (block >> 1));
          const sy = Math.min(rh - 1, by + (block >> 1));
          const si = (sy * rw + sx) * 4;
          const rVal = patch.data[si]!;
          const gVal = patch.data[si + 1]!;
          const bVal = patch.data[si + 2]!;
          for (let py = by; py < Math.min(rh, by + block); py++) {
            for (let px = bx; px < Math.min(rw, bx + block); px++) {
              const pi = (py * rw + px) * 4;
              patch.data[pi] = rVal;
              patch.data[pi + 1] = gVal;
              patch.data[pi + 2] = bVal;
            }
          }
        }
      }
      ctx.putImageData(patch, rx, ry);
    } else {
      const patch = ctx.getImageData(rx, ry, rw, rh);
      boxBlurRgba(patch.data, rw, rh, Math.max(4, Math.round(reg.blockSize ?? 10)));
      ctx.putImageData(patch, rx, ry);
    }
  }
  return count;
}

export function applyWatermarkToContext(
  ctx: Working2DContext,
  canvasW: number,
  canvasH: number,
  wm: WatermarkConfiguration,
  watermarkBitmap?: ImageBitmap | null
): boolean {
  if (!wm.enabled) return false;
  if (wm.kind === 'text' && !wm.text.trim()) return false;
  if (wm.kind === 'image' && !watermarkBitmap) return false;

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, wm.opacity));

  const shortEdge = Math.min(canvasW, canvasH);
  const marginX = Math.max(8, (wm.marginPct / 100) * canvasW);
  const marginY = Math.max(8, (wm.marginPct / 100) * canvasH);
  const angleRad = (wm.rotationDeg * Math.PI) / 180;

  if (wm.kind === 'text') {
    const fontSizePx = Math.max(12, Math.round((wm.fontSizePct / 100) * shortEdge));
    ctx.font = `700 ${fontSizePx}px ${wm.fontFamily === 'serif' ? 'Georgia, serif' : wm.fontFamily === 'monospace' ? 'monospace' : 'system-ui, sans-serif'}`;
    ctx.textBaseline = 'middle';
    const text = wm.text.trim().slice(0, 120);
    const metrics = ctx.measureText(text);
    const maxAllowedW = Math.max(40, canvasW - marginX * 2);
    const drawTextAt = (cx: number, cy: number, align: CanvasTextAlign = 'center') => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.textAlign = align;
      if (wm.shadow) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = Math.max(2, fontSizePx * 0.14);
        ctx.shadowOffsetY = Math.max(1, fontSizePx * 0.06);
      }
      if (wm.outline) {
        ctx.lineWidth = Math.max(1.5, fontSizePx * 0.08);
        ctx.strokeStyle = '#000000';
        ctx.strokeText(text, 0, 0, maxAllowedW);
      }
      ctx.fillStyle = wm.color || '#FFFFFF';
      ctx.fillText(text, 0, 0, maxAllowedW);
      ctx.restore();
    };

    if (wm.position === 'tiled') {
      const stepX = Math.max(metrics.width + 40, (wm.tileSpacingPct / 100) * canvasW);
      const stepY = Math.max(fontSizePx * 2.4, (wm.tileSpacingPct / 100) * canvasH);
      for (let y = marginY; y < canvasH - marginY * 0.5; y += stepY) {
        for (let x = marginX; x < canvasW - marginX * 0.5; x += stepX) {
          drawTextAt(x, y, 'center');
        }
      }
    } else {
      const halfTextW = Math.min(maxAllowedW, metrics.width) / 2;
      const { x, y } = resolvePlacementPoint(
        wm.position,
        canvasW,
        canvasH,
        marginX + halfTextW,
        marginY + fontSizePx / 2,
        wm.customX,
        wm.customY
      );
      drawTextAt(x, y, 'center');
    }
  } else if (watermarkBitmap) {
    const targetW = Math.max(
      16,
      Math.min(canvasW - marginX * 2, (wm.imageScalePct / 100) * canvasW)
    );
    const aspect = watermarkBitmap.height / Math.max(1, watermarkBitmap.width);
    const targetH = Math.max(16, Math.min(canvasH - marginY * 2, targetW * aspect));

    const drawImgAt = (cx: number, cy: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.drawImage(watermarkBitmap, -targetW / 2, -targetH / 2, targetW, targetH);
      ctx.restore();
    };

    if (wm.position === 'tiled') {
      const stepX = Math.max(targetW + 24, (wm.tileSpacingPct / 100) * canvasW);
      const stepY = Math.max(targetH + 24, (wm.tileSpacingPct / 100) * canvasH);
      for (let y = marginY + targetH / 2; y <= canvasH - marginY; y += stepY) {
        for (let x = marginX + targetW / 2; x <= canvasW - marginX; x += stepX) {
          drawImgAt(x, y);
        }
      }
    } else {
      const { x, y } = resolvePlacementPoint(
        wm.position,
        canvasW,
        canvasH,
        marginX + targetW / 2,
        marginY + targetH / 2,
        wm.customX,
        wm.customY
      );
      drawImgAt(x, y);
    }
  }

  ctx.restore();
  return true;
}

function resolvePlacementPoint(
  preset: WatermarkConfiguration['position'],
  canvasW: number,
  canvasH: number,
  padX: number,
  padY: number,
  customX: number,
  customY: number
): { x: number; y: number } {
  const safePadX = Math.min(canvasW / 2, padX);
  const safePadY = Math.min(canvasH / 2, padY);
  switch (preset) {
    case 'top-left':
      return { x: safePadX, y: safePadY };
    case 'top-right':
      return { x: canvasW - safePadX, y: safePadY };
    case 'bottom-left':
      return { x: safePadX, y: canvasH - safePadY };
    case 'bottom-right':
      return { x: canvasW - safePadX, y: canvasH - safePadY };
    case 'center':
      return { x: canvasW / 2, y: canvasH / 2 };
    case 'custom':
    default:
      return {
        x: Math.max(safePadX, Math.min(canvasW - safePadX, customX * canvasW)),
        y: Math.max(safePadY, Math.min(canvasH - safePadY, customY * canvasH)),
      };
  }
}

export async function encodeWorkingCanvasToBlob(params: {
  canvas: WorkingCanvas;
  format: StudioOutputFormat;
  quality: number;
}): Promise<Blob> {
  const { canvas, format, quality } = params;
  const ctx = getWorking2DContext(canvas);

  if (format === 'bmp') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return encodeRgbaToBmpBlob(imgData.data, canvas.width, canvas.height, true);
  }

  const targetMime = format === 'ico' ? 'image/png' : getOutputMimeType(format);
  const qNorm = Math.max(0.01, Math.min(1, quality / 100));

  let pngOrEncodedBlob: Blob;
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    pngOrEncodedBlob = await canvas.convertToBlob({ type: targetMime, quality: qNorm });
  } else {
    const htmlCanvas = canvas as HTMLCanvasElement;
    pngOrEncodedBlob = await new Promise<Blob>((resolve, reject) => {
      htmlCanvas.toBlob(
        b => (b ? resolve(b) : reject(new Error(`Failed to encode ${targetMime}`))),
        targetMime,
        qNorm
      );
    });
  }

  if (pngOrEncodedBlob.type.toLowerCase() !== targetMime.toLowerCase()) {
    throw new Error(
      `Browser encoder does not support ${targetMime} (fell back silently to ${pngOrEncodedBlob.type}).`
    );
  }

  if (format === 'ico') {
    const pngBytes = new Uint8Array(await pngOrEncodedBlob.arrayBuffer());
    return buildIcoFromPngBytes(pngBytes, canvas.width, canvas.height);
  }

  return pngOrEncodedBlob;
}

export async function renderRecipeToWorkingCanvas(params: {
  bitmap: ImageBitmap;
  sourceWidth: number;
  sourceHeight: number;
  recipe: EditRecipe;
  aaeData?: AaeParsedData | null;
  applyExperimentalAae?: boolean;
  previewMaxEdge?: number;
  watermarkBitmap?: ImageBitmap | null;
}): Promise<{
  canvas: WorkingCanvas;
  outputDimensions: ImageDimensions;
  redactedRegionsApplied: number;
  watermarkApplied: boolean;
  experimentalAaeApplied: boolean;
  experimentalAaeNote?: string;
}> {
  const {
    bitmap,
    sourceWidth,
    sourceHeight,
    recipe,
    aaeData,
    applyExperimentalAae = false,
    previewMaxEdge,
    watermarkBitmap,
  } = params;

  const cropGeom = computeCropPixelRect(sourceWidth, sourceHeight, recipe.crop);
  const targetFormat = recipe.compression.format;

  // Stage 1: Crop + Rotate/Flip onto intermediate transformed canvas
  const transCanvas = createWorkingCanvas(cropGeom.outW, cropGeom.outH);
  try {
    const transCtx = getWorking2DContext(transCanvas);
    const hasAlphaOut = formatSupportsTransparency(targetFormat === 'ico' ? 'png' : targetFormat);
    if (!hasAlphaOut) {
      transCtx.fillStyle = sanitizeHexColor(recipe.compression.matteBackground, '#FFFFFF');
      transCtx.fillRect(0, 0, cropGeom.outW, cropGeom.outH);
    } else if (recipe.crop.straightenDeg !== 0) {
      transCtx.clearRect(0, 0, cropGeom.outW, cropGeom.outH);
    }

    transCtx.save();
    transCtx.translate(cropGeom.outW / 2, cropGeom.outH / 2);
    transCtx.rotate(cropGeom.rotRad);
    transCtx.scale(recipe.crop.flipHorizontal ? -1 : 1, recipe.crop.flipVertical ? -1 : 1);
    transCtx.drawImage(
      bitmap,
      cropGeom.sx,
      cropGeom.sy,
      cropGeom.sw,
      cropGeom.sh,
      -cropGeom.sw / 2,
      -cropGeom.sh / 2,
      cropGeom.sw,
      cropGeom.sh
    );
    transCtx.restore();

    // Stage 2: Resize + optional preview proxy downscale
    let resizeGeom = computeStudioResizeDimensions(
      cropGeom.outW,
      cropGeom.outH,
      recipe.resize,
      targetFormat
    );

    if (previewMaxEdge && (resizeGeom.canvasW > previewMaxEdge || resizeGeom.canvasH > previewMaxEdge)) {
      const s = previewMaxEdge / Math.max(resizeGeom.canvasW, resizeGeom.canvasH);
      resizeGeom = {
        canvasW: Math.max(1, Math.round(resizeGeom.canvasW * s)),
        canvasH: Math.max(1, Math.round(resizeGeom.canvasH * s)),
        drawX: Math.round(resizeGeom.drawX * s),
        drawY: Math.round(resizeGeom.drawY * s),
        drawW: Math.max(1, Math.round(resizeGeom.drawW * s)),
        drawH: Math.max(1, Math.round(resizeGeom.drawH * s)),
      };
    }

    const safety = validateDimensionsSafety(
      { width: resizeGeom.canvasW, height: resizeGeom.canvasH },
      false
    );
    if (!safety.valid) {
      throw new Error(safety.reason || 'Output dimensions exceed browser safety limits.');
    }

    const outCanvas = createWorkingCanvas(resizeGeom.canvasW, resizeGeom.canvasH);
    const outCtx = getWorking2DContext(outCanvas);
    outCtx.imageSmoothingEnabled = recipe.resize.resampling !== 'pixelated';
    if ('imageSmoothingQuality' in outCtx) {
      outCtx.imageSmoothingQuality =
        recipe.resize.resampling === 'medium' ? 'medium' : 'high';
    }

    if (!hasAlphaOut) {
      outCtx.fillStyle = sanitizeHexColor(recipe.compression.matteBackground, '#FFFFFF');
      outCtx.fillRect(0, 0, resizeGeom.canvasW, resizeGeom.canvasH);
    } else if (recipe.resize.padToExactDimensions) {
      outCtx.fillStyle = sanitizeHexColor(recipe.resize.padColor, '#000000');
      outCtx.fillRect(0, 0, resizeGeom.canvasW, resizeGeom.canvasH);
    }

    // Optional experimental AAE filter note
    let experimentalAaeApplied = false;
    let experimentalAaeNote: string | undefined;
    if (applyExperimentalAae && aaeData) {
      const plan = buildExperimentalAaeRenderPlan(aaeData);
      if (plan.canApplyAny && plan.cssFilterString !== 'none' && 'filter' in outCtx) {
        outCtx.filter = plan.cssFilterString;
        experimentalAaeApplied = true;
        experimentalAaeNote = plan.disclaimerNote;
      } else {
        experimentalAaeNote = plan.disclaimerNote;
      }
    }

    outCtx.drawImage(
      transCanvas,
      0,
      0,
      cropGeom.outW,
      cropGeom.outH,
      resizeGeom.drawX,
      resizeGeom.drawY,
      resizeGeom.drawW,
      resizeGeom.drawH
    );
    if ('filter' in outCtx) {
      outCtx.filter = 'none';
    }

    // Stage 3: Mathematical pixel adjustments
    if (recipe.adjustments.enabled) {
      const imgData = outCtx.getImageData(0, 0, resizeGeom.canvasW, resizeGeom.canvasH);
      applyPixelAdjustments(imgData, recipe.adjustments);
      outCtx.putImageData(imgData, 0, 0);
    }

    // Stage 4: Permanent redaction masks
    const redactedRegionsApplied = recipe.redaction.enabled
      ? applyRedactionRegions(outCtx, resizeGeom.canvasW, resizeGeom.canvasH, recipe.redaction.regions)
      : 0;

    // Stage 5: Watermark (drawn AFTER redaction only if watermark is active; normalized coords)
    const watermarkApplied = applyWatermarkToContext(
      outCtx,
      resizeGeom.canvasW,
      resizeGeom.canvasH,
      recipe.watermark,
      watermarkBitmap
    );

    return {
      canvas: outCanvas,
      outputDimensions: { width: resizeGeom.canvasW, height: resizeGeom.canvasH },
      redactedRegionsApplied,
      watermarkApplied,
      experimentalAaeApplied,
      experimentalAaeNote,
    };
  } finally {
    releaseWorkingCanvas(transCanvas);
  }
}

export async function readBlobSignatureHex(blob: Blob, len = 12): Promise<string> {
  const bytes = new Uint8Array(await blob.slice(0, len).arrayBuffer());
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

export async function processImageWithRecipe(params: {
  assetId: string;
  file: Blob;
  originalName: string;
  sourceFormat: ImageFormat;
  isAnimated?: boolean;
  recipe: EditRecipe;
  aaeData?: AaeParsedData | null;
  applyExperimentalAae?: boolean;
  nativeHeicSupported?: boolean;
  watermarkBlob?: Blob | null;
  onRequestMainThreadHeic?: (blob: Blob) => Promise<ImageBitmap>;
}): Promise<ImageProcessingResult> {
  const t0 = performance.now();
  const {
    assetId,
    file,
    originalName,
    sourceFormat,
    isAnimated,
    recipe,
    aaeData,
    applyExperimentalAae,
    nativeHeicSupported,
    watermarkBlob,
    onRequestMainThreadHeic,
  } = params;

  const decoded = await decodeStudioSourceToBitmap({
    blob: file,
    format: sourceFormat,
    nativeHeicSupported,
    onRequestMainThreadHeic,
  });

  let wmBitmap: ImageBitmap | null = null;
  if (recipe.watermark.enabled && recipe.watermark.kind === 'image' && watermarkBlob) {
    wmBitmap = await createImageBitmap(watermarkBlob);
  }

  let workingCanvas: WorkingCanvas | null = null;
  try {
    const rendered = await renderRecipeToWorkingCanvas({
      bitmap: decoded.bitmap,
      sourceWidth: decoded.width,
      sourceHeight: decoded.height,
      recipe,
      aaeData,
      applyExperimentalAae,
      watermarkBitmap: wmBitmap,
    });
    workingCanvas = rendered.canvas;

    const encodedBlob = await encodeWorkingCanvasToBlob({
      canvas: workingCanvas,
      format: recipe.compression.format,
      quality: recipe.compression.quality,
    });

    // If permanent solid redactions ran, enforce stripped metadata lock automatically
    const effectivePolicy =
      rendered.redactedRegionsApplied > 0
        ? {
            ...recipe.metadataPolicy,
            mode: 'strip-all' as const,
            stripGps: true,
            stripEmbeddedThumbnail: true,
            flattenedPrivacyLock: true,
          }
        : recipe.metadataPolicy;

    const metaRes = await applyStudioMetadataPolicy({
      sourceBlob: file,
      encodedBlob,
      sourceFormat,
      outputFormat: recipe.compression.format,
      dimensions: rendered.outputDimensions,
      policy: effectivePolicy,
    });

    const verifiedSignatureHex = await readBlobSignatureHex(metaRes.blob);
    const bytesDelta = file.size - metaRes.blob.size;
    const percentSaved = file.size > 0 ? Math.round((bytesDelta / file.size) * 100) : 0;

    const ext = recipe.compression.format;
    const dotIdx = originalName.lastIndexOf('.');
    const baseName = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
    const outputName = `${baseName}.${ext}`;

    const warnings = [...metaRes.warnings];
    let animationNote: string | undefined;
    if (isAnimated) {
      animationNote = 'Animated source decoded Frame 1 only (static output).';
      warnings.push(animationNote);
    }

    return {
      assetId,
      outputName,
      outputFormat: recipe.compression.format,
      outputMime: metaRes.blob.type || getOutputMimeType(recipe.compression.format === 'ico' ? 'png' : recipe.compression.format),
      inputDimensions: { width: decoded.width, height: decoded.height },
      outputDimensions: rendered.outputDimensions,
      originalBytes: file.size,
      outputBytes: metaRes.blob.size,
      bytesDelta,
      percentSaved,
      processingMs: Math.round(performance.now() - t0),
      qualityUsed: recipe.compression.quality,
      metadataPolicyApplied: effectivePolicy.mode,
      gpsRemovedVerified: metaRes.gpsRemovedVerified,
      metadataStrippedVerified: metaRes.metadataStrippedVerified,
      redactedRegionsApplied: rendered.redactedRegionsApplied,
      watermarkApplied: rendered.watermarkApplied,
      animationNote,
      experimentalAaeApplied: rendered.experimentalAaeApplied,
      experimentalAaeNote: rendered.experimentalAaeNote,
      verifiedSignatureHex,
      warnings,
      outputBlob: metaRes.blob,
    };
  } finally {
    decoded.bitmap.close();
    wmBitmap?.close();
    releaseWorkingCanvas(workingCanvas);
  }
}
