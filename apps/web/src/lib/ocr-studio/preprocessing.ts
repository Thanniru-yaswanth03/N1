import type { OcrCropRect, OcrPreprocessConfig } from './types';

export const DEFAULT_OCR_PREPROCESS_CONFIG: OcrPreprocessConfig = {
  rotationDeg: 0,
  grayscale: false,
  contrast: 0,
  thresholdEnabled: false,
  threshold: 145,
  cropNorm: null,
  pdfRenderScale: 1.75,
  preferEmbeddedPdfText: true,
  preserveInterwordSpaces: true,
};

export const OCR_MAX_SAFE_DIMENSION_PX = 2800;
export const OCR_LOW_MEM_DIMENSION_PX = 1800;

export function clampCropRect(crop: OcrCropRect | null | undefined): OcrCropRect | null {
  if (!crop) return null;
  const x = Math.min(0.98, Math.max(0, Number.isFinite(crop.x) ? crop.x : 0));
  const y = Math.min(0.98, Math.max(0, Number.isFinite(crop.y) ? crop.y : 0));
  const maxW = Math.max(0.02, 1 - x);
  const maxH = Math.max(0.02, 1 - y);
  const width = Math.min(maxW, Math.max(0.02, Number.isFinite(crop.width) ? crop.width : 1));
  const height = Math.min(maxH, Math.max(0.02, Number.isFinite(crop.height) ? crop.height : 1));
  if (x <= 0.001 && y <= 0.001 && width >= 0.998 && height >= 0.998) {
    return null;
  }
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(width.toFixed(4)),
    height: Number(height.toFixed(4)),
  };
}

export function computePreprocessedDimensions(
  sourceWidth: number,
  sourceHeight: number,
  config: Pick<OcrPreprocessConfig, 'rotationDeg' | 'cropNorm'>,
  maxSidePx: number = OCR_MAX_SAFE_DIMENSION_PX
): {
  rotatedWidth: number;
  rotatedHeight: number;
  cropPixelX: number;
  cropPixelY: number;
  cropPixelWidth: number;
  cropPixelHeight: number;
  outputWidth: number;
  outputHeight: number;
  downscaleFactor: number;
} {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));
  const swap = config.rotationDeg === 90 || config.rotationDeg === 270;
  const rotatedWidth = swap ? safeH : safeW;
  const rotatedHeight = swap ? safeW : safeH;

  const norm = clampCropRect(config.cropNorm);
  const cropPixelX = norm ? Math.floor(norm.x * rotatedWidth) : 0;
  const cropPixelY = norm ? Math.floor(norm.y * rotatedHeight) : 0;
  const cropPixelWidth = norm
    ? Math.max(8, Math.min(rotatedWidth - cropPixelX, Math.round(norm.width * rotatedWidth)))
    : rotatedWidth;
  const cropPixelHeight = norm
    ? Math.max(8, Math.min(rotatedHeight - cropPixelY, Math.round(norm.height * rotatedHeight)))
    : rotatedHeight;

  const largest = Math.max(cropPixelWidth, cropPixelHeight);
  const downscaleFactor = largest > maxSidePx ? maxSidePx / largest : 1;
  const outputWidth = Math.max(1, Math.round(cropPixelWidth * downscaleFactor));
  const outputHeight = Math.max(1, Math.round(cropPixelHeight * downscaleFactor));

  return {
    rotatedWidth,
    rotatedHeight,
    cropPixelX,
    cropPixelY,
    cropPixelWidth,
    cropPixelHeight,
    outputWidth,
    outputHeight,
    downscaleFactor,
  };
}

/**
 * Pure pixel buffer transform for grayscale, linear contrast, and binary threshold.
 * Operates in-place on an RGBA Uint8ClampedArray for zero-allocation execution.
 */
export function applyPixelPreprocessing(
  rgba: Uint8ClampedArray,
  options: Pick<OcrPreprocessConfig, 'grayscale' | 'contrast' | 'thresholdEnabled' | 'threshold'>
): Uint8ClampedArray {
  const needsGray = options.grayscale || options.thresholdEnabled;
  const contrastClamped = Math.max(-100, Math.min(100, options.contrast));
  const needsContrast = contrastClamped !== 0;
  const needsThreshold = options.thresholdEnabled;

  if (!needsGray && !needsContrast && !needsThreshold) {
    return rgba;
  }

  // Standard linear contrast scaling mapped cleanly from [-100..100] -> [-200..200]
  const c = contrastClamped * 2;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const cutoff = Math.max(0, Math.min(255, Math.round(options.threshold)));

  for (let i = 0; i < rgba.length; i += 4) {
    let r = rgba[i] ?? 0;
    let g = rgba[i + 1] ?? 0;
    let b = rgba[i + 2] ?? 0;

    if (needsGray) {
      const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      r = lum;
      g = lum;
      b = lum;
    }

    if (needsContrast) {
      r = Math.max(0, Math.min(255, Math.round(factor * (r - 128) + 128)));
      g = Math.max(0, Math.min(255, Math.round(factor * (g - 128) + 128)));
      b = Math.max(0, Math.min(255, Math.round(factor * (b - 128) + 128)));
    }

    if (needsThreshold) {
      const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const bin = lum >= cutoff ? 255 : 0;
      r = bin;
      g = bin;
      b = bin;
    }

    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
  }

  return rgba;
}

async function decodeImageDimensionsAndDraw<T>(
  blob: Blob,
  drawCallback: (source: ImageBitmap | HTMLImageElement, width: number, height: number) => T
): Promise<T> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      return drawCallback(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image for OCR preprocessing.'));
        el.src = url;
      });
      return drawCallback(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  throw new Error('Browser canvas image decoding is unavailable in this environment.');
}

function createWorkingCanvas(width: number, height: number): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    throw new Error('DOM canvas is required for browser OCR image preprocessing.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function preprocessImageBlob(
  blob: Blob,
  config: OcrPreprocessConfig,
  maxSidePx: number = OCR_MAX_SAFE_DIMENSION_PX
): Promise<{
  blob: Blob;
  width: number;
  height: number;
  downscaled: boolean;
}> {
  if (!blob || blob.size === 0) {
    throw new Error('Cannot preprocess empty image input.');
  }

  let outputCanvas: HTMLCanvasElement | null = null;
  let rotatedCanvas: HTMLCanvasElement | null = null;

  try {
    const dims = await decodeImageDimensionsAndDraw(blob, (source, srcW, srcH) => {
      if (srcW <= 0 || srcH <= 0) {
        throw new Error('Image has invalid dimensions (0x0).');
      }

      const calculated = computePreprocessedDimensions(srcW, srcH, config, maxSidePx);

      // Step 1: render source (rotated if needed) onto intermediate canvas only if rotation != 0
      let cropSource: CanvasImageSource = source;
      if (config.rotationDeg !== 0) {
        rotatedCanvas = createWorkingCanvas(calculated.rotatedWidth, calculated.rotatedHeight);
        const rCtx = rotatedCanvas.getContext('2d');
        if (!rCtx) throw new Error('Unable to acquire 2D canvas context for rotation.');
        rCtx.save();
        rCtx.translate(calculated.rotatedWidth / 2, calculated.rotatedHeight / 2);
        rCtx.rotate((config.rotationDeg * Math.PI) / 180);
        rCtx.drawImage(source, -srcW / 2, -srcH / 2, srcW, srcH);
        rCtx.restore();
        cropSource = rotatedCanvas;
      }

      // Step 2: crop + scale to bounded output dimensions
      outputCanvas = createWorkingCanvas(calculated.outputWidth, calculated.outputHeight);
      const outCtx = outputCanvas.getContext('2d', { willReadFrequently: true });
      if (!outCtx) throw new Error('Unable to acquire 2D canvas context for OCR preprocessing.');

      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, calculated.outputWidth, calculated.outputHeight);
      outCtx.drawImage(
        cropSource,
        calculated.cropPixelX,
        calculated.cropPixelY,
        calculated.cropPixelWidth,
        calculated.cropPixelHeight,
        0,
        0,
        calculated.outputWidth,
        calculated.outputHeight
      );

      // Step 3: pixel enhancement filters
      if (config.grayscale || config.contrast !== 0 || config.thresholdEnabled) {
        const imgData = outCtx.getImageData(0, 0, calculated.outputWidth, calculated.outputHeight);
        applyPixelPreprocessing(imgData.data, config);
        outCtx.putImageData(imgData, 0, 0);
      }

      return calculated;
    });

    if (!outputCanvas) {
      throw new Error('Preprocessing canvas failed to initialize.');
    }

    const outCanvasFinal: HTMLCanvasElement = outputCanvas;
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvasFinal.toBlob(
        result => {
          if (result) resolve(result);
          else reject(new Error('Failed to encode preprocessed OCR PNG buffer.'));
        },
        'image/png',
        1
      );
    });

    return {
      blob: pngBlob,
      width: dims.outputWidth,
      height: dims.outputHeight,
      downscaled: dims.downscaleFactor < 1,
    };
  } finally {
    if (rotatedCanvas) {
      (rotatedCanvas as HTMLCanvasElement).width = 0;
      (rotatedCanvas as HTMLCanvasElement).height = 0;
    }
    if (outputCanvas) {
      (outputCanvas as HTMLCanvasElement).width = 0;
      (outputCanvas as HTMLCanvasElement).height = 0;
    }
  }
}
