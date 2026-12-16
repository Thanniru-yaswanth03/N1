import { formatSupportsTransparency } from '../image-converter/capabilities';
import { sanitizeHexColor, validateDimensionsSafety } from '../image-converter/validation';
import {
  createWorkingCanvas,
  decodeStudioSourceToBitmap,
  encodeWorkingCanvasToBlob,
  getWorking2DContext,
  readBlobSignatureHex,
  releaseWorkingCanvas,
} from './render-pipeline';
import type { CollageLayoutConfig, ImageFormat } from './types';

export interface CollageCellRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Pure deterministic grid solver for 2-up, 3-up, 4-up, and custom M×N collages.
 */
export function computeCollageCellRects(
  itemCount: number,
  config: CollageLayoutConfig
): CollageCellRect[] {
  const count = Math.max(1, itemCount);
  let cols = Math.max(1, config.columns);
  let rows = Math.max(1, config.rows);

  if (config.mode === '2-up-horizontal') {
    cols = Math.min(count, 2);
    rows = Math.ceil(count / cols);
  } else if (config.mode === '2-up-vertical') {
    cols = 1;
    rows = count;
  } else if (config.mode === '3-up-grid') {
    cols = count >= 3 ? 2 : count;
    rows = count >= 3 ? 2 : 1;
  } else if (config.mode === '4-up-grid') {
    cols = 2;
    rows = Math.max(2, Math.ceil(count / 2));
  } else {
    rows = Math.max(1, Math.min(6, Math.max(rows, Math.ceil(count / cols))));
  }

  const pad = Math.max(0, Math.min(200, config.paddingPx));
  const gap = Math.max(0, Math.min(120, config.spacingPx));

  const innerW = Math.max(32, config.width - pad * 2 - gap * (cols - 1));
  const innerH = Math.max(32, config.height - pad * 2 - gap * (rows - 1));

  // Special hero-top layout for exact 3-up grid (1 wide hero top + 2 side-by-side bottom)
  if (config.mode === '3-up-grid' && count === 3) {
    const halfH = Math.floor(innerH / 2);
    const halfW = Math.floor(innerW / 2);
    return [
      { index: 0, x: pad, y: pad, width: Math.floor(config.width - pad * 2), height: halfH },
      { index: 1, x: pad, y: pad + halfH + gap, width: halfW, height: innerH - halfH },
      {
        index: 2,
        x: pad + halfW + gap,
        y: pad + halfH + gap,
        width: innerW - halfW,
        height: innerH - halfH,
      },
    ];
  }

  const cellW = Math.floor(innerW / cols);
  const cellH = Math.floor(innerH / rows);
  const rects: CollageCellRect[] = [];

  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (r >= rows) break;
    rects.push({
      index: i,
      x: pad + c * (cellW + gap),
      y: pad + r * (cellH + gap),
      width: cellW,
      height: cellH,
    });
  }

  return rects;
}

export async function renderCollageImage(params: {
  items: Array<{ id: string; blob: Blob; format: ImageFormat }>;
  config: CollageLayoutConfig;
  nativeHeicSupported?: boolean;
}): Promise<{ blob: Blob; width: number; height: number; signatureHex: string }> {
  const { items, config, nativeHeicSupported = false } = params;
  if (items.length === 0) {
    throw new Error('Select at least one image to build a collage.');
  }

  const targetFmt = config.outputFormat === 'ico' ? 'png' : config.outputFormat;
  const safeDims = validateDimensionsSafety({ width: config.width, height: config.height }, false);
  if (!safeDims.valid) {
    throw new Error(safeDims.reason || 'Collage dimensions exceed browser canvas budget.');
  }

  const canvas = createWorkingCanvas(config.width, config.height);
  try {
    const ctx = getWorking2DContext(canvas);
    const supportsAlpha = formatSupportsTransparency(targetFmt);
    const bgHex = sanitizeHexColor(config.backgroundColor, '#0F172A');

    if (!supportsAlpha || config.backgroundColor.toLowerCase() !== 'transparent') {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, config.width, config.height);
    }

    const rects = computeCollageCellRects(items.length, config);
    for (const cell of rects) {
      const item = items[cell.index];
      if (!item) continue;

      const decoded = await decodeStudioSourceToBitmap({
        blob: item.blob,
        format: item.format,
        nativeHeicSupported,
      });

      try {
        ctx.save();
        ctx.beginPath();
        ctx.rect(cell.x, cell.y, cell.width, cell.height);
        ctx.clip();

        if (config.fitMode === 'cover') {
          const scale = Math.max(cell.width / decoded.width, cell.height / decoded.height);
          const drawW = decoded.width * scale;
          const drawH = decoded.height * scale;
          const drawX = cell.x + (cell.width - drawW) / 2;
          const drawY = cell.y + (cell.height - drawH) / 2;
          ctx.drawImage(decoded.bitmap, drawX, drawY, drawW, drawH);
        } else {
          const scale = Math.min(cell.width / decoded.width, cell.height / decoded.height);
          const drawW = decoded.width * scale;
          const drawH = decoded.height * scale;
          const drawX = cell.x + (cell.width - drawW) / 2;
          const drawY = cell.y + (cell.height - drawH) / 2;
          ctx.drawImage(decoded.bitmap, drawX, drawY, drawW, drawH);
        }
        ctx.restore();
      } finally {
        decoded.bitmap.close();
      }
    }

    const blob = await encodeWorkingCanvasToBlob({
      canvas,
      format: targetFmt,
      quality: config.quality,
    });
    const signatureHex = await readBlobSignatureHex(blob);

    return {
      blob,
      width: config.width,
      height: config.height,
      signatureHex,
    };
  } finally {
    releaseWorkingCanvas(canvas);
  }
}
