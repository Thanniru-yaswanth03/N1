# N1 2.0 Typed Tool & Operation Registry (`apps/web/src/lib/tools/registry.ts`)

> Establishes declarative capability metadata, browser requirements, privacy guarantees, and statically analyzable per-tool dynamic loading across all 32 client-side tools, laying the contract consumed by Phase 06+ Command Palette, File Inspector, Smart Clipboard, and N1 Flow workflows. Build & isolation test results live in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

---

## 1. Registry Architecture (`apps/web/src/types/tool.ts` & `registry.ts`)

- **Coverage:** Catalogs all **32 tools** across `developer`, `text`, `calculator`, and `image` categories (`id: n1.tool.<slug>`, `version: 2.0.0`, `privacy: '100-percent-client-side'`).
- **34 Registered Operations (`REGISTERED_OPERATION_IDS`):** Maps `1` primary operation ID per tool (`32`) plus specialized batch/archive adapters `image.batch.convert` and `archive.zip.build` (`34` total verified by `validateToolRegistryConsistency()`).
- **Alias Resolution:** `TOOL_ALIASES` resolves `/tools/qr-generator` cleanly to canonical slug `qr-code-generator` (`resolveToolSlug`, `getRegisteredTool`).
- **Inline Fast-Path Helper:** `createInlineOperationAdapter` wraps pure synchronous/lightweight transforms without Worker spawn latency while preserving normalized error and cancellation checks.

---

## 2. Per-Tool Lazy Loading & Boundary Isolation (`ToolRunner.tsx`)

- **Heavy Standalone Extraction:** Heavy tools (`CronParserTool.tsx`, `RegexTesterTool.tsx`, `MarkdownFormatterTool.tsx`, `JpgToPdfTool.tsx`, `QrGeneratorTool.tsx`, `ImageMetadataTool.tsx`) were split out of `DeveloperTools.tsx`, `TextTools.tsx`, and `ImagePdfTools.tsx` so lightweight tools (`percentage-calculator`, `json-formatter`, `word-counter`, `slug-generator`) never fetch `pdf-lib`, `qrcode`, `exifr`, `cron-parser`, `cronstrue`, `marked`, or `dompurify`.
- **Resilient Chunk Loading:** `ToolRunner.tsx` binds all 32 utilities via explicit static `next/dynamic` imports wrapped in `ToolChunkErrorBoundary` providing a working **Retry Loading Tool** recovery button on chunk fetch failure, paired with `min-h-[380px] sm:min-h-[420px]` loading skeletons to suppress CLS and `ssr: false` on file-input media/PDF tools so file inputs hydrate before interaction.
