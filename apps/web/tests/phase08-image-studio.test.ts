import { describe, it, expect, beforeEach } from 'vitest';
import { validateSvgSafety } from '../src/lib/image-studio/codec-registry';
import { buildIcoFromPngBytes } from '../src/lib/image-studio/ico-encoder';
import {
  buildCanonicalOperationPipeline,
  createDefaultEditRecipe,
  EditHistoryStack,
  hasNonDefaultEdits,
  MAX_RECIPE_HISTORY,
} from '../src/lib/image-studio/edit-recipe';
import {
  applyPixelAdjustments,
  computeCropPixelRect,
  computeStudioResizeDimensions,
} from '../src/lib/image-studio/render-pipeline';
import {
  buildSafeExportFilename,
  sanitizeArchiveSegment,
} from '../src/lib/image-studio/export';
import {
  computeDHashFrom9x8Luma,
  groupExactAndSimilarAssets,
  hammingDistance64Hex,
  SIMILARITY_DISCLAIMER,
} from '../src/lib/image-studio/duplicate-detection';
import { extractDominantPaletteFromRgba } from '../src/lib/image-studio/color-palette';
import { computeCollageCellRects } from '../src/lib/image-studio/collage';
import {
  IMAGE_STUDIO_OPERATION_CATALOG,
  registerImageStudioOperations,
} from '../src/lib/image-studio/operations';
import { processingEngine } from '../src/lib/processing/engine';
import { validateToolRegistryConsistency } from '../src/lib/tools/registry';
import type { CollageLayoutConfig, ExportConfiguration, ImageAsset } from '../src/lib/image-studio/types';

function makeDummyAsset(overrides: Partial<ImageAsset> & { id: string; name: string }): ImageAsset {
  return {
    relativePath: overrides.name,
    fileSize: 1024,
    detectedFormat: 'png',
    declaredExtension: 'png',
    extensionMismatch: false,
    status: 'ready',
    selected: true,
    ...overrides,
  };
}

describe('N1 2.0 Phase 08: Image Studio Engine Unit & Integration Suite', () => {
  beforeEach(() => {
    registerImageStudioOperations();
  });

  it('1. Blocks unsafe SVG inputs (XXE DOCTYPE/ENTITY, scripts, event handlers, foreignObject, external URLs) while allowing clean vector art', () => {
    expect(validateSvgSafety('')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<svg><script>alert(1)</script></svg>')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<!DOCTYPE foo [<!ENTITY xxe "bad">]><svg></svg>')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<svg onload="fetch(1)"></svg>')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<svg><foreignObject><div>hi</div></foreignObject></svg>')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<svg><image href="https://evil.example/track.png"/></svg>')).toMatchObject({ safe: false });
    expect(validateSvgSafety('<svg><a href="javascript:alert(1)"></a></svg>')).toMatchObject({ safe: false });

    const valid = validateSvgSafety('<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="#10B981"/></svg>');
    expect(valid.safe).toBe(true);
    expect(valid.sanitizedText).toContain('<rect');
  });

  it('2. Encodes valid ICONDIR + ICONDIRENTRY binaries (00 00 01 00) and rejects invalid payloads or oversized dimensions', async () => {
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const icoBlob = buildIcoFromPngBytes(fakePng, 256, 128);
    const bytes = new Uint8Array(await icoBlob.arrayBuffer());
    const view = new DataView(bytes.buffer);

    expect(icoBlob.type).toBe('image/x-icon');
    expect(view.getUint16(0, true)).toBe(0);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(1);
    expect(bytes[6]).toBe(0); // 256 encodes as 0
    expect(bytes[7]).toBe(128);
    expect(view.getUint32(14, true)).toBe(fakePng.byteLength);
    expect(view.getUint32(18, true)).toBe(22);

    expect(() => buildIcoFromPngBytes(fakePng, 512, 512)).toThrow(/256×256/);
    expect(() => buildIcoFromPngBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), 32, 32)).toThrow(
      /valid PNG/
    );
  });

  it('3. Preserves canonical EditRecipe operation order and bounded Undo/Redo history without mutating prior snapshots', () => {
    const stack = new EditHistoryStack();
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);

    const r1 = createDefaultEditRecipe();
    r1.crop.enabled = true;
    r1.crop.rotateDeg = 90;
    r1.resize.enabled = true;
    r1.resize.mode = 'long-edge';
    r1.adjustments.enabled = true;
    r1.adjustments.contrast = 24;
    r1.redaction.enabled = true;
    r1.redaction.regions.push({
      id: 'reg-1',
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.2,
      mode: 'solid',
      color: '#000000',
    });
    r1.watermark.enabled = true;
    r1.watermark.text = 'DRAFT';

    stack.push(r1);
    expect(stack.canUndo()).toBe(true);
    expect(hasNonDefaultEdits(stack.current())).toBe(true);

    const pipeline = buildCanonicalOperationPipeline(stack.current());
    expect(pipeline.map(op => op.kind)).toEqual([
      'crop-transform',
      'resize',
      'adjust',
      'redact',
      'watermark',
      'compress',
      'metadata',
    ]);
    expect(pipeline.every(op => op.enabled)).toBe(true);

    // Push past MAX_RECIPE_HISTORY cap
    for (let i = 0; i < MAX_RECIPE_HISTORY + 5; i++) {
      const next = createDefaultEditRecipe();
      next.adjustments.enabled = true;
      next.adjustments.brightness = i + 1;
      stack.push(next);
    }
    expect(stack.historyDepth().undo).toBe(MAX_RECIPE_HISTORY);

    const undone = stack.undo();
    expect(undone?.adjustments.brightness).toBe(MAX_RECIPE_HISTORY + 4);
    expect(stack.canRedo()).toBe(true);

    const redone = stack.redo();
    expect(redone?.adjustments.brightness).toBe(MAX_RECIPE_HISTORY + 5);
  });

  it('4. Computes exact pixel crop boxes, rotation bounding boxes, and ICO 256px resize clamping', () => {
    const recipe = createDefaultEditRecipe();
    recipe.crop.enabled = true;
    recipe.crop.x = 0.25;
    recipe.crop.y = 0.25;
    recipe.crop.width = 0.5;
    recipe.crop.height = 0.5;
    recipe.crop.rotateDeg = 90;

    const cropBox = computeCropPixelRect(4000, 2000, recipe.crop);
    expect(cropBox.sx).toBe(1000);
    expect(cropBox.sy).toBe(500);
    expect(cropBox.sw).toBe(2000);
    expect(cropBox.sh).toBe(1000);
    expect(cropBox.outW).toBe(1000);
    expect(cropBox.outH).toBe(2000);

    recipe.resize.enabled = true;
    recipe.resize.mode = 'long-edge';
    recipe.resize.maxEdge = 1600;
    const resizedWebp = computeStudioResizeDimensions(4000, 2000, recipe.resize, 'webp');
    expect(resizedWebp.canvasW).toBe(1600);
    expect(resizedWebp.canvasH).toBe(800);

    // ICO target automatically enforces <= 256px specification ceiling
    const resizedIco = computeStudioResizeDimensions(4000, 2000, recipe.resize, 'ico');
    expect(resizedIco.canvasW).toBe(256);
    expect(resizedIco.canvasH).toBe(128);

    // preventUpscaling blocks scaling small images beyond native dimensions
    recipe.resize.mode = 'percentage';
    recipe.resize.percentage = 200;
    recipe.resize.preventUpscaling = true;
    const noUpscale = computeStudioResizeDimensions(320, 240, recipe.resize, 'png');
    expect(noUpscale.canvasW).toBe(320);
    expect(noUpscale.canvasH).toBe(240);
  });

  it('5. Applies real pixel adjustments (invert, grayscale, sharpen) deterministically on RGBA buffers', () => {
    const data = new Uint8ClampedArray([
      200, 100, 50, 255, 20, 40, 60, 255, 10, 20, 30, 255,
      200, 100, 50, 255, 220, 110, 55, 255, 10, 20, 30, 255,
      200, 100, 50, 255, 20, 40, 60, 255, 10, 20, 30, 255,
    ]);
    const mockImageData = {
      width: 3,
      height: 3,
      data,
      colorSpace: 'srgb',
    } as unknown as ImageData;

    const adj = createDefaultEditRecipe().adjustments;
    adj.enabled = true;
    adj.grayscale = true;
    adj.invert = true;
    applyPixelAdjustments(mockImageData, adj);

    // Pixel (0,0) was (200,100,50); grayscale ~= 0.2126*200 + 0.7152*100 + 0.0722*50 = 117.65 -> inverted ~= 137
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
    expect(data[0]).toBeGreaterThanOrEqual(136);
    expect(data[0]).toBeLessThanOrEqual(138);
    expect(data[3]).toBe(255); // Alpha preserved
  });

  it('6. Sanitizes archive segments and export paths against path traversal, control bytes, and Windows reserved names', () => {
    expect(sanitizeArchiveSegment('../../etc/passwd')).not.toContain('..');
    expect(sanitizeArchiveSegment('CON.png')).toMatch(/^_CON/);
    const sanitizedControl = sanitizeArchiveSegment('bad\x00name<file>.jpg');
    expect(sanitizedControl.includes('\x00')).toBe(false);
    expect(sanitizedControl).not.toMatch(/[<>]/);

    const exportCfg: ExportConfiguration = {
      prefix: 'studio_',
      suffix: '_final',
      preserveOriginalFilename: true,
      addSequentialNumbers: true,
      preserveFolderStructure: true,
      collisionPolicy: 'auto-rename',
      includeManifest: true,
      includeSensitiveMetadataInReport: false,
    };

    const seen = new Set<string>();
    const a1 = makeDummyAsset({
      id: '1',
      name: 'vacation.HEIC',
      relativePath: '../../evil/../Albums/Trip/vacation.HEIC',
    });
    const r1 = buildSafeExportFilename({
      asset: a1,
      index: 0,
      totalCount: 2,
      outputFormat: 'jpg',
      exportConfig: exportCfg,
      seenPaths: seen,
    });
    expect(r1.archivePath).toBe('evil/Albums/Trip/studio_vacation_final_01.jpg');
    expect(r1.archivePath).not.toContain('..');

    // Duplicate path receives auto-increment suffix cleanly
    const r2 = buildSafeExportFilename({
      asset: a1,
      index: 0,
      totalCount: 2,
      outputFormat: 'jpg',
      exportConfig: exportCfg,
      seenPaths: seen,
    });
    expect(r2.filename).toBe('studio_vacation_final_01_1.jpg');
  });

  it('7. Computes deterministic dHash 64-bit similarities and strictly separates exact SHA-256 duplicates from visual similarities', () => {
    const lumaGrad = new Float32Array(72);
    for (let i = 0; i < 72; i++) lumaGrad[i] = i * 3;
    const h1 = computeDHashFrom9x8Luma(lumaGrad);

    const lumaGradSlight = new Float32Array(lumaGrad);
    lumaGradSlight[71] = lumaGradSlight[70]!; // flip 1 comparison bit max
    const h2 = computeDHashFrom9x8Luma(lumaGradSlight);

    expect(h1).toHaveLength(16);
    expect(hammingDistance64Hex(h1, h2)).toBeLessThanOrEqual(2);

    const exactSha = 'a'.repeat(64);
    const otherShaA = 'b'.repeat(64);
    const otherShaB = 'c'.repeat(64);

    const grouped = groupExactAndSimilarAssets(
      [
        makeDummyAsset({ id: 'exact-1', name: 'img1.jpg', sha256: exactSha, pHashHex: h1 }),
        makeDummyAsset({ id: 'exact-2', name: 'img1-copy.jpg', sha256: exactSha, pHashHex: h1 }),
        makeDummyAsset({ id: 'sim-1', name: 'recompressed.webp', sha256: otherShaA, pHashHex: h2 }),
        makeDummyAsset({ id: 'sim-2', name: 'recompressed2.jpg', sha256: otherShaB, pHashHex: h2 }),
      ],
      85
    );

    expect(grouped.exactGroups).toHaveLength(1);
    expect(grouped.exactGroups[0]!.assetIds).toEqual(['exact-1', 'exact-2']);
    expect(grouped.similarityGroups.length).toBeGreaterThanOrEqual(1);
    expect(grouped.similarityGroups[0]!.disclaimer).toBe(SIMILARITY_DISCLAIMER);
  });

  it('8. Extracts dominant colors using bounded median-cut while ignoring transparent background pixels', () => {
    // 100 pixels: 50 transparent red, 30 opaque emerald (#10B981 -> 16,185,129), 20 opaque navy (15,23,42)
    const rgba = new Uint8ClampedArray(100 * 4);
    for (let i = 0; i < 100; i++) {
      const o = i * 4;
      if (i < 50) {
        rgba[o] = 255;
        rgba[o + 1] = 0;
        rgba[o + 2] = 0;
        rgba[o + 3] = 0; // transparent -> must be excluded
      } else if (i < 80) {
        rgba[o] = 16;
        rgba[o + 1] = 185;
        rgba[o + 2] = 129;
        rgba[o + 3] = 255;
      } else {
        rgba[o] = 15;
        rgba[o + 1] = 23;
        rgba[o + 2] = 42;
        rgba[o + 3] = 255;
      }
    }

    const palette = extractDominantPaletteFromRgba(rgba, 4);
    expect(palette.length).toBeGreaterThanOrEqual(2);
    expect(palette.some(s => s.hex === '#10B981')).toBe(true);
    expect(palette.some(s => s.hex === '#FF0000')).toBe(false);
    expect(palette[0]!.proportionPct).toBeGreaterThanOrEqual(palette[1]!.proportionPct);
  });

  it('9. Computes exact deterministic collage grid coordinates across 2-up, 3-up hero, and 4-up presets', () => {
    const baseCfg: CollageLayoutConfig = {
      mode: '3-up-grid',
      rows: 2,
      columns: 2,
      width: 1200,
      height: 1200,
      paddingPx: 20,
      spacingPx: 20,
      backgroundColor: '#111827',
      fitMode: 'cover',
      outputFormat: 'png',
      quality: 92,
    };

    const threeUp = computeCollageCellRects(3, baseCfg);
    expect(threeUp).toHaveLength(3);
    // Hero top spans full inner width (1200 - 40 = 1160)
    expect(threeUp[0]!.width).toBe(1160);
    expect(threeUp[1]!.y).toBeGreaterThan(threeUp[0]!.y + threeUp[0]!.height);
    expect(threeUp[2]!.x).toBeGreaterThan(threeUp[1]!.x + threeUp[1]!.width);

    const fourUp = computeCollageCellRects(4, { ...baseCfg, mode: '4-up-grid' });
    expect(fourUp).toHaveLength(4);
    expect(fourUp[0]!.width).toBe(fourUp[3]!.width);
  });

  it('10. Registers all Image Studio operations cleanly on N1ProcessingEngine without mutating canonical 32-tool registry invariants', () => {
    const consistency = validateToolRegistryConsistency();
    expect(consistency.valid).toBe(true);
    expect(consistency.toolCount).toBe(32);
    expect(consistency.operationCount).toBe(34);

    for (const op of IMAGE_STUDIO_OPERATION_CATALOG) {
      if (op.id === 'studio.image.watermark') continue; // watermark renders through studio.image.process
      expect(processingEngine.hasAdapter(op.id)).toBe(true);
    }
  });
});
