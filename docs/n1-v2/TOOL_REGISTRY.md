# N1 2.0 Typed Tool & Operation Registry (`apps/web/src/lib/tools/registry.ts`)

> Establishes declarative capability metadata, browser requirements, privacy guarantees, and statically analyzable per-tool dynamic loading across all 32 client-side tools, laying the contract consumed by Phase 06+ Command Palette, File Inspector, Smart Clipboard, and N1 Flow workflows. Build & isolation test results live in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

---

## 1. Registry Architecture (`apps/web/src/types/tool.ts` & `registry.ts`)

- **Coverage:** Catalogs all **32 tools** across `developer`, `text`, `calculator`, and `image` categories (`id: n1.tool.<slug>`, `version: 2.0.0`, `privacy: '100-percent-client-side'`).
- **34 Registered Tool Operations + Studio Operations (`REGISTERED_OPERATION_IDS` / `IMAGE_STUDIO_OPERATION_CATALOG` / `PDF_STUDIO_OPERATION_CATALOG` / `DEV_STUDIO_OPERATION_CATALOG`):** Maps `1` primary operation ID per tool (`32`) plus specialized batch/archive adapters `image.batch.convert` and `archive.zip.build` (`34` canonical tool registry entries verified by `validateToolRegistryConsistency()`), while Phase 08 [`operations.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/image-studio/operations.ts) registers `7` Image Studio runtime adapters (`studio.image.*`), Phase 09 [`operations.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/pdf-studio/operations.ts) registers `6` PDF Studio runtime adapters (`studio.pdf.*`), and Phase 10 [`operations.ts`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/developer-studio/operations.ts) registers `4` Developer Studio runtime adapters (`studio.dev.*`, `5` documented catalog workflows including Worker SQLite WASM) directly onto `N1ProcessingEngine` without inflating the `32`-tool catalog.
- **Alias Resolution:** `TOOL_ALIASES` resolves `/tools/qr-generator` cleanly to canonical slug `qr-code-generator` (`resolveToolSlug`, `getRegisteredTool`).
- **Inline Fast-Path Helper:** `createInlineOperationAdapter` wraps pure synchronous/lightweight transforms without Worker spawn latency while preserving normalized error and cancellation checks.

---

## 2. Per-Tool Lazy Loading & Boundary Isolation (`ToolRunner.tsx`)

- **Heavy Standalone Extraction:** Heavy tools (`CronParserTool.tsx`, `RegexTesterTool.tsx`, `MarkdownFormatterTool.tsx`, `JpgToPdfTool.tsx`, `QrGeneratorTool.tsx`, `ImageMetadataTool.tsx`) were split out of `DeveloperTools.tsx`, `TextTools.tsx`, and `ImagePdfTools.tsx` so lightweight tools (`percentage-calculator`, `json-formatter`, `word-counter`, `slug-generator`) never fetch `pdf-lib`, `qrcode`, `exifr`, `cron-parser`, `cronstrue`, `marked`, or `dompurify`.
- **Resilient Chunk Loading:** `ToolRunner.tsx` binds all 32 utilities via explicit static `next/dynamic` imports wrapped in `ToolChunkErrorBoundary` providing a working **Retry Loading Tool** recovery button on chunk fetch failure, paired with `min-h-[380px] sm:min-h-[420px]` loading skeletons to suppress CLS and `ssr: false` on file-input media/PDF tools so file inputs hydrate before interaction.
