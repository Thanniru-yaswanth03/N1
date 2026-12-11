# N1 Lens — Universal Local File Inspector (`apps/web/src/lib/inspection/` & `/inspect`)

> **Phase 07 Deliverable (`F06`):** Real browser-local format signature inspection, structural metadata parsing, Apple `.AAE` sidecar pairing, streaming SHA-256/SHA-512 checksums, safe content previews, and typed workspace tool handoffs — **zero external uploads**.

---

## 1. Architecture & Modules

- **Store & Runner (`apps/web/src/lib/inspection/lens-store.ts`):**
  - Session-RAM singleton `lensStore` managing imported files via `sharedAssetStore.acquireFromFile(file, 'lens')`, capped to `MAX_LENS_FILES = 64`.
  - Runs `lens.file.inspect` (`extractFileMetadata`) and `lens.file.checksum` (`hashBlobInChunks` / dedicated Web Worker `file-hash.worker.ts`) through `N1ProcessingEngine` so all tasks appear live inside **N1 Activity** with real progress and cancellation support.
- **Magic-Byte Signature Detector (`apps/web/src/lib/inspection/format-detector.ts`):**
  - Inspects bounded `<= 64 KB` header/tail slices using magic-byte signatures rather than trusting filenames.
  - Covers PNG, JPEG, WebP, GIF, BMP, ICO, TIFF, AVIF, HEIC/HEIF (`ftyp` ISO-BMFF brands), SVG, PDF, ZIP (plus OOXML Office signature hints `.docx`/`.xlsx`/`.pptx` via entry check), TAR, GZIP, WAV, MP3, FLAC, OGG, MP4, WebM, JSON, XML, CSV/TSV, Apple `.AAE`, binary `bplist00`, UTF-8 text/Markdown, and disguised scripts/HTML (`Extension Mismatch` flags).
  - Surfaces clear distinction: **extension spoofing detection is not full malware scanning**.
- **Metadata & Container Parser (`apps/web/src/lib/inspection/metadata-extractor.ts`):**
  - **Images:** Fast header parsers (PNG `IHDR`, JPEG SOF0/SOF2, GIF87a/89a, BMP, WebP `VP8 `/`VP8L`/`VP8X` + EXIF via `exifr`), color depth, estimated decoded RGBA RAM (`width × height × 4`), GPS presence flags, and animated frame indicators.
  - **PDF:** Lazy-loaded `pdf-lib` (`ignoreEncryption: true`) inspection reporting page count, page dimensions, PDF version, title/author/creator metadata, and encrypted-document boundaries without bypassing DRM.
  - **Archives (ZIP & TAR):** Central-directory & USTAR header parsing *without extracting entries to RAM or disk*, flagging suspicious compression ratios (zip bombs) and `../` path traversal entries.
  - **Structured Text & Media:** Bounded `256 KB` preview for text/JSON/XML/CSV (with DTD/XXE declaration guard on XML and formula-injection warning on CSV), plus browser `<audio>`/`<video>` metadata duration/dimensions and WAV/FLAC header parsing without FFmpeg WASM.
  - **Apple `.AAE` Sidecars:** Parses XML & binary plist headers, extracts adjustment operations/version hints, and matches paired `.HEIC`/`.JPG`/`.MOV` originals imported in the same inspection batch.
- **Streaming Cryptography (`apps/web/src/lib/inspection/hash-stream.ts` & `file-hash.worker.ts`):**
  - Computes exact **SHA-256** (`WebCrypto` / pure TS fallback) and **SHA-512** (32-bit `(hi, lo)` `Uint32Array` arithmetic) simultaneously in `1 MB` chunks inside `file-hash.worker.ts` with mid-stream `AbortSignal` cancellation (`DUP-1`/`DUP-2` identical-hash grouping + `.sha256` manifest download + expected hash verification).
- **Safe Previews & Sanitized Exports (`SafeFilePreview.tsx` & `export.ts`):**
  - SVG files render safely inside sandboxed `<img>` tags or `textContent` source views (**never inline `<svg>` DOM injection or `dangerouslySetInnerHTML`**).
  - HTML/script/unknown binary payloads display escaped plain hex/text dumps only (`0` script execution).
  - CSV exports apply CWE-1236 formula-prefix escaping (`'`, `\t`, `\r`, `=`, `+`, `-`, `@`), and JSON/CSV reports exclude device/GPS/author strings unless explicitly opted in via UI checkbox.
- **Registry-Backed Tool Recommendations (`recommendations.ts`):**
  - Maps detected formats strictly to registered `TOOL_REGISTRY` slugs and launches them in `/workspace` or standalone routes via `N1HandoffStore`.
