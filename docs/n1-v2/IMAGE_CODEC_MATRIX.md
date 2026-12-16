# N1 Image Codec Support & Honesty Matrix (Phase 08)

Last updated: `2026-12-16` (`n1-v2` / Phase 08)

Every codec row below reflects the actual runtime implementation in [`codec-registry.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/codec-registry.ts), [`decoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/decoder.ts), [`encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/encoder.ts), [`ico-encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/ico-encoder.ts), and [`bmp-encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/bmp-encoder.ts). Capabilities are probed live at startup (`probeCodecCapabilityMatrix()`); unsupported browser encoders are disabled automatically rather than faking output formats.

## 1. Input Decoder Matrix

| Input Format | Extensions | Mechanism | Transparency | Animation Policy | Safety / Validation Notes |
| --- | --- | --- | --- | --- | --- |
| **JPEG** | `.jpg`, `.jpeg` | Native `createImageBitmap` / `<img>` + EXIF orientation normalization | No | Static | Signature validated (`FF D8 FF`) via [`format-detector.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/format-detector.ts) |
| **PNG** | `.png` | Native `createImageBitmap` / `<img>` | Yes | First Frame Only (APNG static export) | `89 50 4E 47` header validated; fast IHDR dimension probe |
| **WebP** | `.webp` | Native `createImageBitmap` / `<img>` | Yes | First Frame Only | `RIFF....WEBP` verified |
| **AVIF** | `.avif` | Native browser decoder (when supported) | Yes | Static / First Frame | `ftypavif` / `ftypavis` ISO BMFF brand check |
| **BMP** | `.bmp` | Native browser decoder | Yes | Static | `42 4D` header check |
| **GIF** | `.gif` | Native browser decoder | Yes | First Frame Only | `GIF87a` / `GIF89a` verified; UI discloses static Frame 1 export |
| **TIFF** | `.tif`, `.tiff` | `utif2` pure-JS TIFF decoder (up to 64 MP cap) | Yes | Multi-page Frame 1 | `II*\0` / `MM\0*` verified |
| **HEIC / HEIF** | `.heic`, `.heif` | Native Safari decoder where available; otherwise MIT `heic-to` / libheif WASM | Yes | First Frame Only | ISO BMFF `ftypheic`/`ftypheix`/`ftypmif1`; raw UI tiles use safe monospace badge when native `<img>` cannot decode |
| **SVG** | `.svg` | Sandboxed Blob URL -> `<img>` -> Canvas rasterization | Yes | Static rasterization | Screened by [`validateSvgSafety()`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/codec-registry.ts) (blocks `<script>`, `on*`, `<foreignObject>`, `<!DOCTYPE`/`<!ENTITY>`, `javascript:`/`vbscript:`, external `http(s)://` refs); never injected into active DOM; max 4096×4096 raster |
| **Apple Sidecar** | `.aae` | Property-list parser ([`aae-parser.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/aae-parser.ts)) | N/A | Metadata Only | Never generates fake images from XML/plist alone; auto-pairs case-insensitively with `.HEIC`/`.JPG`/`.JPEG` originals in the same folder or via manual pairing dropdown |

## 2. Output Encoder Matrix

| Output Format | Extensions | Encoder Mechanism | Lossy Quality | Transparency Preservation | Constraints & Verification |
| --- | --- | --- | --- | --- | --- |
| **JPG / JPEG** | `.jpg`, `.jpeg` | Canvas / OffscreenCanvas `image/jpeg` | Yes (1–100) | Composite matte (configurable background color) | Verified `FF D8 FF` magic bytes |
| **PNG** | `.png` | Canvas / OffscreenCanvas `image/png` | Lossless | Yes | Verified `89 50 4E 47` magic bytes |
| **WebP** | `.webp` | Canvas / OffscreenCanvas `image/webp` | Yes (1–100) | Yes | Verified `RIFF....WEBP` magic bytes |
| **AVIF** | `.avif` | Runtime-probed native `image/avif` | Yes (1–100) | Yes | **Probed live**: disabled automatically on Chromium/Firefox/WebKit builds where Canvas `toBlob('image/avif')` falls back to PNG |
| **BMP** | `.bmp` | Pure-TypeScript 32-bit/24-bit BGRA/BGR encoder ([`bmp-encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-converter/bmp-encoder.ts)) | Lossless | Matte or BGRA | Verified `42 4D` signature |
| **ICO** | `.ico` | Pure-TypeScript PNG-in-ICO container encoder ([`ico-encoder.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/ico-encoder.ts)) | Lossless PNG | Yes | Enforces `1×1` to `256×256` ICO spec bounds (`0` byte = `256px`), `00 00 01 00` ICONDIR signature |

## 3. Pipeline Limitations (Honest Technical Disclosure)
1. **Color Depth:** Standard HTML Canvas 2D operates in **8-bit sRGB**. 10-bit/16-bit Display-P3 or wide-gamut ProPhoto RAW fidelity is not preserved end-to-end when Canvas re-encodes pixels.
2. **Animated Inputs:** Animated GIF/WebP/APNG inputs decode **Frame 1** for static image processing and export.
3. **Experimental AAE Rendering:** Apple `.AAE` adjustments use proprietary Core Image filter graphs (`PAE`/`CIPhotoEffect`, etc.). N1 Studio supports basic monochrome/crop hints where readable and never claims exact Apple Photos pixel parity.
