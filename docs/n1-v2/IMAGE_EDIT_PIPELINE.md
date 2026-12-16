# N1 Image Studio Non-Destructive Edit Pipeline (Phase 08)

Last updated: `2026-12-16` (`n1-v2` / Phase 08)

## 1. Non-Destructive Recipe Model (`EditRecipe` v1)
Defined in [`types.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/types.ts) and [`edit-recipe.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/edit-recipe.ts):

- **Original File Integrity:** Source `File` / `Blob` objects live untouched in `SharedAssetStore` and `N1ImageStudioController.rawFiles`. Previews and batch exports always re-decode from the original source file and never mutate originals.
- **Undo / Redo Stack:** `EditHistoryStack` stores up to `MAX_RECIPE_HISTORY = 30` deep-cloned `EditRecipe` snapshots so previous edits can be undone/redone deterministically without retaining multiple decoded full-resolution pixel bitmaps in memory.
- **Per-Asset Overrides:** Batch actions default to the active global recipe, with explicit `Copy Recipe to Selected Batch` / `Clear Override` support per asset.

## 2. Canonical Stage Execution Order
Both interactive bounded Stage Previews (`<= 1200px` max edge inside [`StudioStageCanvas.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/StudioStageCanvas.tsx)) and full-resolution exports (`processImageWithRecipe()` in [`render-pipeline.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/render-pipeline.ts)) execute identically ordered stages (`buildCanonicalOperationPipeline()`):

1. **Orientation Normalization (Decode Stage):** Native decoder / EXIF orientation normalized via `decodeStudioSourceToBitmap()`.
2. **`crop-transform`:** Fractional crop (`x`, `y`, `width`, `height`), orthogonal rotation (`0°`/`90°`/`180°`/`270°`), fine straightening (`-45°..+45°`), and horizontal/vertical flips (`computeCropPixelRect()`).
3. **`resize`:** `original`, `dimensions`, `percentage`, `long-edge`, `short-edge`, and `fit-bounds`, with optional aspect lock, `preventUpscaling`, letterbox padding, resampling quality, and automatic `256×256` ICO clamping (`computeStudioResizeDimensions()`).
4. **`adjust`:** Explicit RGBA buffer math (`applyPixelAdjustments()`): Exposure (`2^(e/50)`), Brightness, Contrast, Shadows, Highlights, Warmth, Gamma (`pow`), Saturation, Vibrance, Grayscale, Sepia, Invert, 3×3 unsharp-mask Sharpen, and separable Box Blur.
5. **`redact`:** Burns normalized mask regions permanently onto pixels (`solid` opaque fill forcing alpha `255`, `pixelate` block sampling, or localized `blur`). See [`IMAGE_PRIVACY.md`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/n1-v2/IMAGE_PRIVACY.md).
6. **`watermark`:** Normalized text stamp, custom logo bitmap stamp, or rotated tiled diagonal grid (`position`: corner presets, `center`, `custom`, `tiled`).
7. **`compress`:** Codec encoding (`jpg`/`jpeg`/`png`/`webp`/`avif`/`bmp`/`ico`) or bounded 7-step binary search (`compressToTargetSize()` in [`compression.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/compression.ts)) targeting an approximate KB ceiling with opt-in downscale fallback and honest pass/miss reporting.
8. **`metadata`:** Strip/retain EXIF policy enforcement (`applyStudioMetadataPolicy()`) + embedded output header signature verification.
