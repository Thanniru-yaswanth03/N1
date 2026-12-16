import { formatSupportsLossyQuality } from '../image-converter/capabilities';
import { buildIcoFromPngBytes } from './ico-encoder';
import { encodeWorkingCanvasToBlob, renderRecipeToWorkingCanvas, releaseWorkingCanvas, decodeStudioSourceToBitmap, createWorkingCanvas, getWorking2DContext, readBlobSignatureHex } from './render-pipeline';
import { applyStudioMetadataPolicy } from './metadata';
import type { AaeParsedData } from '../image-converter/types';
import type {
  EditRecipe,
  ImageFormat,
  ImageProcessingResult,
} from './types';

export interface TargetSizeCompressionOutcome {
  result: ImageProcessingResult;
  requestedTargetBytes: number;
  actualOutputBytes: number;
  targetAchieved: boolean;
  iterations: number;
  resizedForTarget: boolean;
  note?: string;
}

/**
 * Bounded binary search over lossy encoder quality (5..98%) to approach a user-specified byte target.
 * Never alters dimensions unless allowResizeFallbackForTarget === true.
 * Never fabricates savings if the encoder cannot reach the requested byte budget.
 */
export async function compressToTargetSize(params: {
  assetId: string;
  file: Blob;
  originalName: string;
  sourceFormat: ImageFormat;
  recipe: EditRecipe;
  aaeData?: AaeParsedData | null;
  applyExperimentalAae?: boolean;
  nativeHeicSupported?: boolean;
  watermarkBlob?: Blob | null;
  signal?: AbortSignal;
}): Promise<TargetSizeCompressionOutcome> {
  const t0 = performance.now();
  const {
    assetId,
    file,
    originalName,
    sourceFormat,
    recipe,
    aaeData,
    applyExperimentalAae,
    nativeHeicSupported,
    watermarkBlob,
    signal,
  } = params;

  const targetFmt = recipe.compression.format;
  const targetKb = Math.max(5, Math.min(50_000, recipe.compression.targetSizeKb ?? 250));
  const requestedTargetBytes = targetKb * 1024;
  const isLossy =
    targetFmt !== 'ico' &&
    formatSupportsLossyQuality(targetFmt);

  const decoded = await decodeStudioSourceToBitmap({
    blob: file,
    format: sourceFormat,
    nativeHeicSupported,
  });

  let wmBitmap: ImageBitmap | null = null;
  if (recipe.watermark.enabled && recipe.watermark.kind === 'image' && watermarkBlob) {
    wmBitmap = await createImageBitmap(watermarkBlob);
  }

  let bestBlob: Blob | null = null;
  let bestQuality = recipe.compression.quality;
  let bestDims = { width: decoded.width, height: decoded.height };
  let iterations = 0;
  let resizedForTarget = false;
  let note: string | undefined;

  const runEncodePass = async (passRecipe: EditRecipe, q: number): Promise<Blob> => {
    if (signal?.aborted) {
      throw new Error('Compression cancelled by user.');
    }
    const rendered = await renderRecipeToWorkingCanvas({
      bitmap: decoded.bitmap,
      sourceWidth: decoded.width,
      sourceHeight: decoded.height,
      recipe: {
        ...passRecipe,
        compression: { ...passRecipe.compression, quality: q },
      },
      aaeData,
      applyExperimentalAae,
      watermarkBitmap: wmBitmap,
    });
    try {
      bestDims = rendered.outputDimensions;
      const rawBlob = await encodeWorkingCanvasToBlob({
        canvas: rendered.canvas,
        format: targetFmt,
        quality: q,
      });
      return rawBlob;
    } finally {
      releaseWorkingCanvas(rendered.canvas);
    }
  };

  try {
    if (!recipe.compression.targetSizeEnabled || !isLossy) {
      if (recipe.compression.targetSizeEnabled && !isLossy) {
        note = `${targetFmt.toUpperCase()} is lossless — target KB quality search is unavailable without switching to JPG, WebP, or AVIF.`;
      }
      bestQuality = isLossy ? recipe.compression.quality : 100;
      bestBlob = await runEncodePass(recipe, bestQuality);
      iterations = 1;
    } else {
      // Bounded binary search (max 7 iterations across quality 8..96)
      let low = 8;
      let high = 96;
      let bestPassingBlob: Blob | null = null;
      let bestPassingQuality = low;

      for (let step = 0; step < 7; step++) {
        if (signal?.aborted) throw new Error('Compression cancelled by user.');
        const mid = Math.round((low + high) / 2);
        iterations++;
        const candidate = await runEncodePass(recipe, mid);

        if (candidate.size <= requestedTargetBytes) {
          bestPassingBlob = candidate;
          bestPassingQuality = mid;
          low = mid + 1;
        } else {
          if (!bestBlob || candidate.size < bestBlob.size) {
            bestBlob = candidate;
            bestQuality = mid;
          }
          high = mid - 1;
        }
        if (low > high) break;
      }

      if (bestPassingBlob) {
        bestBlob = bestPassingBlob;
        bestQuality = bestPassingQuality;
      } else if (recipe.compression.allowResizeFallbackForTarget && bestBlob && bestBlob.size > requestedTargetBytes) {
        // Explicit authorized dimension fallback (up to 3 stepped downscales at quality 72)
        for (const scalePct of [75, 55, 35]) {
          if (signal?.aborted) throw new Error('Compression cancelled by user.');
          iterations++;
          const baseW = bestDims.width;
          const baseH = bestDims.height;
          const downRecipe: EditRecipe = {
            ...recipe,
            resize: {
              ...recipe.resize,
              enabled: true,
              mode: 'dimensions',
              width: Math.max(32, Math.round((baseW * scalePct) / 100)),
              height: Math.max(32, Math.round((baseH * scalePct) / 100)),
              maintainAspectRatio: true,
              preventUpscaling: true,
            },
          };
          const candidate = await runEncodePass(downRecipe, 72);
          bestBlob = candidate;
          bestQuality = 72;
          resizedForTarget = true;
          if (candidate.size <= requestedTargetBytes) {
            break;
          }
        }
      }

      if (bestBlob && bestBlob.size > requestedTargetBytes) {
        note = `Target ${targetKb} KB was not reached at minimum search quality (${bestQuality}% -> ${(bestBlob.size / 1024).toFixed(1)} KB). Enable resize fallback or lower dimensions.`;
      }
    }

    if (!bestBlob) {
      // Edge fallback: ensure canvas produces valid blob cleanly
      const canvas = createWorkingCanvas(bestDims.width, bestDims.height);
      getWorking2DContext(canvas);
      const raw = await encodeWorkingCanvasToBlob({ canvas, format: targetFmt, quality: bestQuality });
      releaseWorkingCanvas(canvas);
      bestBlob = raw;
    }

    if (targetFmt === 'ico' && bestBlob.type !== 'image/x-icon') {
      bestBlob = buildIcoFromPngBytes(new Uint8Array(await bestBlob.arrayBuffer()), bestDims.width, bestDims.height);
    }

    const effectivePolicy =
      recipe.redaction.enabled && recipe.redaction.regions.length > 0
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
      encodedBlob: bestBlob,
      sourceFormat,
      outputFormat: targetFmt,
      dimensions: bestDims,
      policy: effectivePolicy,
    });

    const dotIdx = originalName.lastIndexOf('.');
    const baseName = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
    const verifiedSignatureHex = await readBlobSignatureHex(metaRes.blob);
    const bytesDelta = file.size - metaRes.blob.size;
    const percentSaved = file.size > 0 ? Math.round((bytesDelta / file.size) * 100) : 0;
    const targetAchieved = recipe.compression.targetSizeEnabled
      ? metaRes.blob.size <= requestedTargetBytes
      : true;

    const warnings = [...metaRes.warnings];
    if (note) warnings.push(note);
    if (bytesDelta < 0) {
      warnings.push(
        `Encoded output (${(metaRes.blob.size / 1024).toFixed(1)} KB) is larger than the original (${(file.size / 1024).toFixed(1)} KB).`
      );
    }

    const result: ImageProcessingResult = {
      assetId,
      outputName: `${baseName}.${targetFmt}`,
      outputFormat: targetFmt,
      outputMime: metaRes.blob.type,
      inputDimensions: { width: decoded.width, height: decoded.height },
      outputDimensions: bestDims,
      originalBytes: file.size,
      outputBytes: metaRes.blob.size,
      bytesDelta,
      percentSaved,
      processingMs: Math.round(performance.now() - t0),
      qualityUsed: bestQuality,
      targetSizeRequestedKb: recipe.compression.targetSizeEnabled ? targetKb : undefined,
      targetAchieved,
      compressionIterations: iterations,
      metadataPolicyApplied: effectivePolicy.mode,
      gpsRemovedVerified: metaRes.gpsRemovedVerified,
      metadataStrippedVerified: metaRes.metadataStrippedVerified,
      redactedRegionsApplied: recipe.redaction.enabled ? recipe.redaction.regions.length : 0,
      watermarkApplied: recipe.watermark.enabled,
      verifiedSignatureHex,
      warnings,
      outputBlob: metaRes.blob,
    };

    return {
      result,
      requestedTargetBytes,
      actualOutputBytes: metaRes.blob.size,
      targetAchieved,
      iterations,
      resizedForTarget,
      note,
    };
  } finally {
    decoded.bitmap.close();
    wmBitmap?.close();
  }
}
