import { buildExperimentalAaeRenderPlan } from './aae-renderer';
import { encodeRgbaToBmpBlob } from './bmp-encoder';
import {
  formatSupportsLossyQuality,
  formatSupportsTransparency,
  getOutputMimeType,
} from './capabilities';
import { DecodedRasterResult } from './decoder';
import { applyMetadataPolicy } from './metadata';
import {
  AaeParsedData,
  ConversionSettings,
  ImageDimensions,
  InputImageFormat,
} from './types';
import {
  computeTargetDimensions,
  sanitizeHexColor,
  validateDimensionsSafety,
} from './validation';

export interface EncodePipelineResult {
  blob: Blob;
  outputDimensions: ImageDimensions;
  outputMime: string;
  metadataPreserved: boolean;
  gpsStripped: boolean;
  experimentalAaeApplied: boolean;
  experimentalAaeNote?: string;
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Any2DContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createWorkingCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  throw new Error('Neither OffscreenCanvas nor HTMLCanvasElement is supported.');
}

function get2DContext(canvas: AnyCanvas): Any2DContext {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    throw new Error('Failed to acquire 2D rendering context.');
  }
  return ctx as Any2DContext;
}

function releaseCanvas(canvas: AnyCanvas | null): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore cleanup error
  }
}

async function canvasToEncodedBlob(
  canvas: AnyCanvas,
  mimeType: string,
  qualityNormalized: number
): Promise<Blob> {
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    const blob = await canvas.convertToBlob({ type: mimeType, quality: qualityNormalized });
    if (blob.type.toLowerCase() !== mimeType.toLowerCase()) {
      throw new Error(
        `Browser encoder does not support outputting ${mimeType} (fell back to ${blob.type}).`
      );
    }
    return blob;
  }

  const htmlCanvas = canvas as HTMLCanvasElement;
  return await new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob(
      blob => {
        if (!blob) {
          reject(new Error(`Browser failed to encode canvas to ${mimeType}.`));
          return;
        }
        if (blob.type.toLowerCase() !== mimeType.toLowerCase()) {
          reject(
            new Error(
              `Browser does not support encoding ${mimeType} directly (returned ${blob.type}).`
            )
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      qualityNormalized
    );
  });
}

/**
 * Applies EXIF/TIFF Orientation (1..8) if the decoder returned unoriented raw pixels.
 */
function normalizePendingOrientation(
  decoded: DecodedRasterResult
): { source: ImageBitmap | AnyCanvas; width: number; height: number; tempCanvas: AnyCanvas | null } {
  const { bitmap, imageData, width, height, pendingOrientation } = decoded;

  let sourceDrawable: ImageBitmap | AnyCanvas;
  let helperCanvas: AnyCanvas | null = null;

  if (bitmap) {
    sourceDrawable = bitmap;
  } else if (imageData) {
    helperCanvas = createWorkingCanvas(width, height);
    get2DContext(helperCanvas).putImageData(imageData, 0, 0);
    sourceDrawable = helperCanvas;
  } else {
    throw new Error('Decoder produced neither bitmap nor imageData.');
  }

  if (!pendingOrientation || pendingOrientation === 1) {
    return { source: sourceDrawable, width, height, tempCanvas: helperCanvas };
  }

  const swapDims = pendingOrientation >= 5 && pendingOrientation <= 8;
  const outW = swapDims ? height : width;
  const outH = swapDims ? width : height;
  const orientedCanvas = createWorkingCanvas(outW, outH);
  const octx = get2DContext(orientedCanvas);

  switch (pendingOrientation) {
    case 2:
      octx.transform(-1, 0, 0, 1, width, 0);
      break;
    case 3:
      octx.transform(-1, 0, 0, -1, width, height);
      break;
    case 4:
      octx.transform(1, 0, 0, -1, 0, height);
      break;
    case 5:
      octx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      octx.transform(0, 1, -1, 0, height, 0);
      break;
    case 7:
      octx.transform(0, -1, -1, 0, height, width);
      break;
    case 8:
      octx.transform(0, -1, 1, 0, 0, width);
      break;
  }

  octx.drawImage(sourceDrawable as CanvasImageSource, 0, 0);
  releaseCanvas(helperCanvas);

  return {
    source: orientedCanvas,
    width: outW,
    height: outH,
    tempCanvas: orientedCanvas,
  };
}

/**
 * Full transformation, resizing, optional experimental AAE pass, encoding, and metadata preservation pipeline.
 */
export async function transformAndEncodeImage(params: {
  decoded: DecodedRasterResult;
  sourceFormat: InputImageFormat;
  sourceBytes?: Uint8Array;
  settings: ConversionSettings;
  lowMemoryMode: boolean;
  aaeData?: AaeParsedData | null;
}): Promise<EncodePipelineResult> {
  const { decoded, sourceFormat, sourceBytes, settings, lowMemoryMode, aaeData } = params;

  const oriented = normalizePendingOrientation(decoded);
  let activeSource: ImageBitmap | AnyCanvas = oriented.source;
  let activeW = oriented.width;
  let activeH = oriented.height;
  let aaeTempCanvas: AnyCanvas | null = null;
  let targetCanvas: AnyCanvas | null = null;

  let experimentalAaeApplied = false;
  let experimentalAaeNote: string | undefined;

  try {
    // 1. Validate dimensions safely
    const srcSafety = validateDimensionsSafety({ width: activeW, height: activeH }, lowMemoryMode);
    if (!srcSafety.valid) {
      throw new Error(srcSafety.reason || 'Image dimensions exceed browser safety limits.');
    }

    // 2. Apply optional Experimental AAE adjustments (honestly and only if decodable)
    if (settings.applyExperimentalAaeAdjustments && aaeData) {
      const plan = buildExperimentalAaeRenderPlan(aaeData);
      experimentalAaeNote = plan.disclaimerNote;
      if (plan.canApplyAny) {
        const crop = plan.cropNormalized;
        const sx = crop ? Math.round(crop.x * activeW) : 0;
        const sy = crop ? Math.round(crop.y * activeH) : 0;
        const sw = crop ? Math.max(1, Math.round(crop.width * activeW)) : activeW;
        const sh = crop ? Math.max(1, Math.round(crop.height * activeH)) : activeH;

        aaeTempCanvas = createWorkingCanvas(sw, sh);
        const actx = get2DContext(aaeTempCanvas);
        if (plan.cssFilterString !== 'none' && 'filter' in actx) {
          actx.filter = plan.cssFilterString;
        }
        if (Math.abs(plan.straightenDegrees) > 0.05) {
          const rad = (plan.straightenDegrees * Math.PI) / 180;
          actx.translate(sw / 2, sh / 2);
          actx.rotate(rad);
          actx.drawImage(activeSource as CanvasImageSource, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
        } else {
          actx.drawImage(activeSource as CanvasImageSource, sx, sy, sw, sh, 0, 0, sw, sh);
        }

        activeSource = aaeTempCanvas;
        activeW = sw;
        activeH = sh;
        experimentalAaeApplied = true;
      }
    }

    // 3. Compute destination geometry
    const targetDims = computeTargetDimensions({ width: activeW, height: activeH }, settings);
    const dstSafety = validateDimensionsSafety(targetDims, lowMemoryMode);
    if (!dstSafety.valid) {
      throw new Error(dstSafety.reason || 'Target output dimensions exceed safe canvas limits.');
    }

    const outW = targetDims.width;
    const outH = targetDims.height;
    targetCanvas = createWorkingCanvas(outW, outH);
    const ctx = get2DContext(targetCanvas);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const keepAlpha =
      formatSupportsTransparency(settings.outputFormat) && settings.preserveTransparency;

    if (!keepAlpha) {
      ctx.fillStyle = sanitizeHexColor(settings.backgroundColor, '#FFFFFF');
      ctx.fillRect(0, 0, outW, outH);
    }

    // Determine draw size inside rotated canvas coordinate space
    const is90or270 = settings.rotation === 90 || settings.rotation === 270;
    const preRotBoxW = is90or270 ? outH : outW;
    const preRotBoxH = is90or270 ? outW : outH;

    let drawW = preRotBoxW;
    let drawH = preRotBoxH;
    let srcX = 0;
    let srcY = 0;
    let srcW = activeW;
    let srcH = activeH;

    if (settings.resizeMode === 'custom' && settings.maintainAspectRatio) {
      if (settings.fitMode === 'contain') {
        const scale = Math.min(preRotBoxW / activeW, preRotBoxH / activeH);
        drawW = activeW * scale;
        drawH = activeH * scale;
      } else if (settings.fitMode === 'cover') {
        const targetAspect = preRotBoxW / preRotBoxH;
        const srcAspect = activeW / activeH;
        if (srcAspect > targetAspect) {
          srcW = activeH * targetAspect;
          srcX = (activeW - srcW) / 2;
        } else {
          srcH = activeW / targetAspect;
          srcY = (activeH - srcH) / 2;
        }
      }
    }

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (settings.rotation !== 0) {
      ctx.rotate((settings.rotation * Math.PI) / 180);
    }
    ctx.scale(settings.flipHorizontal ? -1 : 1, settings.flipVertical ? -1 : 1);
    ctx.drawImage(
      activeSource as CanvasImageSource,
      srcX,
      srcY,
      srcW,
      srcH,
      -drawW / 2,
      -drawH / 2,
      drawW,
      drawH
    );
    ctx.restore();

    // 4. Encode to target format
    let encodedBlob: Blob;
    const mimeType = getOutputMimeType(settings.outputFormat);

    if (settings.outputFormat === 'bmp') {
      const imgData = ctx.getImageData(0, 0, outW, outH);
      encodedBlob = encodeRgbaToBmpBlob(imgData.data, outW, outH, keepAlpha);
    } else {
      const quality = formatSupportsLossyQuality(settings.outputFormat)
        ? Math.max(0.01, Math.min(1, settings.quality / 100))
        : 1;
      encodedBlob = await canvasToEncodedBlob(targetCanvas, mimeType, quality);
    }

    // 5. Preserve or strip EXIF/GPS metadata post-encoding
    const metaResult = await applyMetadataPolicy({
      encodedBlob,
      sourceBytes,
      sourceFormat,
      outputFormat: settings.outputFormat,
      metadataMode: settings.metadataMode,
      dimensions: targetDims,
    });

    return {
      blob: metaResult.blob,
      outputDimensions: targetDims,
      outputMime: mimeType,
      metadataPreserved: metaResult.preserved,
      gpsStripped: metaResult.gpsStripped,
      experimentalAaeApplied,
      experimentalAaeNote,
    };
  } finally {
    if (decoded.bitmap) {
      try {
        decoded.bitmap.close();
      } catch {
        // ignore
      }
    }
    releaseCanvas(oriented.tempCanvas);
    releaseCanvas(aaeTempCanvas);
    releaseCanvas(targetCanvas);
  }
}
