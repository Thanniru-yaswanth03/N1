# N1 Image Studio Privacy, Metadata Scrubbing & Permanent Redaction (Phase 08)

Last updated: `2026-12-16` (`n1-v2` / Phase 08)

## 1. Zero-Upload Local Guarantee
- Every workflow under `/studio/image` and `/tools/image-converter` runs **100% locally in the browser** via `OffscreenCanvas`/`HTMLCanvasElement`, Web Workers, `SharedAssetStore`, `N1ProcessingEngine`, and `fflate` client-side ZIP streaming.
- Playwright E2E and automated network audits confirmed **zero `/api/*` requests and zero external origin image uploads** during import, decode, redact, edit, duplicate scan, palette extraction, collage rendering, N1 Lens inspection handoff, and ZIP export.
- Source files and edits are **never stored in `localStorage`**.

## 2. Metadata Audit & Removal Policies
Implemented in [`metadata.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/metadata.ts) using `exifr`:
- Audits GPS coordinates (`hasGps`), camera make/model/lens (`hasCameraInfo`), timestamps (`hasTimestamps`), Software/Artist/Creator/Copyright, XMP (`<x:xmpmeta`), IPTC (`8BIM`), embedded EXIF thumbnails (`ThumbnailOffset`), and ICC profile descriptions.
- Policies: `strip-all`, `strip-location`, `preserve-supported` (best-effort; re-encoded Canvas pixels inherently strip unpreserved EXIF/XMP/IPTC tags), and `custom`.
- When exporting metadata reports as JSON (`buildSafeMetadataExportReport()`), sensitive GPS latitude/longitude and device serials are excluded unless the user explicitly enables **Include sensitive GPS/device tags in exported JSON report**.

## 3. Permanent Pixel Redaction Guarantees
- **True pixel destruction:** Opaque **Solid** masks execute directly over the decoded RGBA canvas pixels inside Stage 5 (`redact`), overwriting both color channels and forcing alpha to `255` — never stored as removable SVG/HTML overlays. Verified via pixel-level E2E assertions reading downloaded PNG output bytes back via Canvas `getImageData()`.
- **Automatic Privacy Lock (`flattenedPrivacyLock`):** Adding any redaction region forces `strip-all` metadata mode (`stripGps: true`, `stripEmbeddedThumbnail: true`) so an original unredacted EXIF thumbnail cannot leak sensitive content inside a redacted image.
- **Pixelate / Blur disclosure:** The Privacy inspector explicitly warns users that solid opaque black/color masks permanently destroy pixel data, whereas blur/pixelate transforms can retain low-frequency structure against specialized reconstruction attacks.

## 4. Untrusted Archive & File Input Safety
- Magic-byte signature detection rejects executables (`MZ`, `ELF`), HTML/scripts (`<!doctype html`, `<script>`), and malformed files without crashing sibling batch files.
- Untrusted SVGs pass `validateSvgSafety()` before offline blob rasterization and are never mounted into the React/browser DOM.
- Batch ZIP filenames pass `sanitizeArchiveSegment()` & `buildSafeExportFilename()` ([`export.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/export.ts)) blocking `../` path traversal, Windows reserved names (`CON`, `PRN`, `NUL`, etc.), control bytes, and filename collisions.
