# N1 Image Studio Architecture (Phase 08)

Last updated: `2026-12-16` (`n1-v2` / Phase 08)

## 1. Route & Lazy Isolation
- **Route:** [`/studio/image`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/app/studio/image/page.tsx) wrapped cleanly via `SiteShell` (`workspace` shell mode) with lazy client mounting inside [`ImageStudioRouteClient.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/ImageStudioRouteClient.tsx).
- **Bundle Discipline:** `/studio/image` ships a `1.57 kB` route entry (`105 kB` First Load JS including `103 kB` shared core), deferring `ImageStudioWorkbench`, `utif2`, `exifr`, `heic-to` WASM, and `fflate` from global initial page loads.
- **Preserved Utilities:** All 32 tools under `/tools/[slug]` remain completely intact. `/tools/image-converter` retains its dedicated streamlined converter view and exposes an `Open Full Image Studio →` handoff button transferring queued assets via `handoffStore` (`IMAGE_STUDIO_TARGET = '__n1_image_studio__'`).

## 2. Core Modules (`apps/web/src/lib/image-studio/`)
- [`types.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/types.ts): Versioned `EditRecipe` v1 contracts, `ImageAsset`, `ImageProcessingResult`, `CodecCapabilityMatrix`, duplicate/palette/collage/export types.
- [`codec-registry.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/codec-registry.ts): Live capability probing (`probeCodecCapabilityMatrix()`) and `validateSvgSafety()` pre-raster screening.
- [`ico-encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/ico-encoder.ts): Pure-TypeScript PNG-in-ICO binary container builder (`1×1`..`256×256`).
- [`edit-recipe.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/edit-recipe.ts): Canonical 8-stage pipeline order & bounded `EditHistoryStack` (`MAX_RECIPE_HISTORY = 30`).
- [`render-pipeline.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/render-pipeline.ts): Non-destructive canvas pixel processor (`crop-transform`, `resize`, `adjust`, `redact`, `watermark`, `compress`, `metadata`).
- [`compression.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/compression.ts): Bounded 7-step binary search (`compressToTargetSize()`) for approximate target KB budgets with opt-in downscale fallback.
- [`duplicate-detection.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/duplicate-detection.ts): Strict separation of exact SHA-256 binary duplicates (`EXACT-*`) from 64-bit grayscale `dHash` (`9×8`) perceptual similarity (`SIM-*`) with transparent non-probability disclosure (`SIMILARITY_DISCLAIMER`).
- [`color-palette.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/color-palette.ts): Deterministic median-cut dominant swatch extractor (`extractDominantPaletteFromRgba()`) excluding transparent pixels (`a < 32`).
- [`collage.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/collage.ts): Deterministic multi-image collage layout solver & renderer (`2-up-horizontal`, `2-up-vertical`, `3-up-grid` hero, `4-up-grid`, `custom-grid`).
- [`export.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/export.ts): Path-traversal / Windows-reserved filename sanitizer (`sanitizeArchiveSegment()`, `buildSafeExportFilename()`) & streaming split ZIP assembly (`buildStudioZipArchives()`).
- [`operations.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/operations.ts): Registers `studio.image.process`, `studio.image.compress`, `studio.image.redact`, `studio.image.palette`, `studio.image.duplicates`, `studio.image.collage`, and `studio.image.export-zip` cleanly on `N1ProcessingEngine` without altering `TOOLS` count (`32`).
- [`studio-store.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/studio-store.ts): Instance-scoped `N1ImageStudioController` backed by `SharedAssetStore`, `N1ProcessingEngine`, `ResourceLifecycle`, and `acquireHeavyWorkload()`.

## 3. UI Components (`apps/web/src/components/image-studio/`)
- [`ImageStudioWorkbench.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/ImageStudioWorkbench.tsx): Desktop 3-pane adaptive workbench (`StudioAssetStrip` + `StudioStageCanvas` + `StudioInspectors`) plus dedicated `< 1024px` bottom mode dock + modal slide-up sheet (`Mobile Image Studio Controls`).
- [`StudioStageCanvas.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/StudioStageCanvas.tsx): Edited, draggable Split (`aria-valuenow`), 2-Up, and Original comparisons; zoom/pan/pinch/Fit-100%; transparency checkerboard toggle; eyedropper pixel sampler; keyboard crop nudging; quick opaque redaction insertion.
- [`StudioAssetStrip.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/StudioAssetStrip.tsx): Windowed 60-item filmstrip queue, filename search, status tabs (`All`, `Done`, `Err`, `AAE`), Apple `.AAE` manual pairing, and inline `+ Shelf` / `Lens` handoffs.
- [`StudioInspectors.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/image-studio/StudioInspectors.tsx): 10 contextual inspectors across Convert, Resize, Crop, Adjust, Compress, Watermark, Privacy & Redact, Duplicates & Color, Collage, and Export.

## 4. Platform Integrations
- **Sidebar / Navigation / Dashboard / Command Center:** Added `Image Studio` (`/studio/image`) across [`AppSidebar.tsx`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/shell/AppSidebar.tsx), [`shell-mode.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/shell/shell-mode.ts), `/tools`, `/dashboard`, and [`registry.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/commands/registry.ts) (8 Studio commands).
- **N1 Lens, Clipboard & Activity:** Images inspected in N1 Lens (`/inspect`), dropped onto N1 Clipboard, or produced by studio jobs can round-trip directly into `/studio/image`, and Studio outputs open back into N1 Lens with one click (`Verify in N1 Lens →`).
