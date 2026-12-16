# N1 Typed Asset Handoffs & Scoped Tool Persistence (`apps/web/src/lib/handoff/` & `instance-state.tsx`)

> **Phase 07–10 Integration Contract:** Eliminates Phase 06's `6`-tab eviction limitation across all **32** client tools and enables zero-copy typed handoffs between **N1 Lens**, **N1 Image Studio** (`IMAGE_STUDIO_TARGET = '__n1_image_studio__'`), **N1 PDF Studio** (`PDF_STUDIO_TARGET = '__n1_pdf_studio__'`), **N1 Developer Studio** (`DEV_STUDIO_TARGET = '__n1_dev_studio__'`), **N1 Clipboard**, **N1 Activity**, **Workspace Tabs**, and standalone tools.

---

## 1. Typed Cross-Service Handoff Pipeline (`handoff-store.ts`, `types.ts`)

- **Strict Target Validation:** `N1HandoffStore` checks destination tool slugs against `TOOL_REGISTRY` (`LENS_INSPECTOR_TARGET` targets `/inspect`, `IMAGE_STUDIO_TARGET` targets `/studio/image`, `PDF_STUDIO_TARGET` targets `/studio/pdf`, `DEV_STUDIO_TARGET` targets `/studio/developer` across text, data, code, logs, and `.sqlite` assets) before queuing payloads (`file-batch`, `text`, `json`, `url`, `checksum`).
- **Asset Ownership & Zero Duplication:** File payloads pass `assetId` handles backed by `sharedAssetStore.acquire(...)` / `.release(...)` instead of copying `ArrayBuffer` blobs or serializing binary files into query parameters / `localStorage`.
- **Workspace Auto-Targeting:** Calling `handoffStore.sendToTool(targetSlug, payload, 'workspace-tab' | 'workspace-split')` queues the payload for the newly opened `instanceId` and navigates via Next.js router to `/workspace?tool=<slug>` where `useIncomingToolHandoff(targetSlug, handler)` consumes it exactly once on mount.

---

## 2. Full 32-Tool Session State Persistence (`useWorkspaceScopedState`)

- Phase 06 verified `7` tools with `useWorkspaceScopedState`; Phase 07 completed adoption across all remaining `25` utilities (`32 / 32` registered tools total):
  - `DeveloperTools.tsx` (`JsonFormatter`, `Base64`, `UrlEncoder`, `UuidGenerator`, `JwtDecoder`, `HashGenerator`, `TimestampConverter`, `SqlFormatter`, `HttpStatus`)
  - `TextTools.tsx` (`WordCounter`, `CharacterCounter`, `CaseConverter`, `DuplicateLines`, `TextCleaner`, `TextDiff`, `SlugGenerator`)
  - `CalculatorTools.tsx` (`GstCalculator`, `EmiCalculator`, `DiscountCalculator`, `AgeCalculator` + `PercentageCalculator`)
  - `RegexTesterTool`, `MarkdownFormatterTool`, `QrGeneratorTool`, `ImageMetadataTool`, `JpgToPdfTool` (with safe Object URL revocation on unmount + reconstruction from retained `File` objects), `ImagePdfTools` (`ImageCompressor`, `ImageResizer`, `JpgToPng`, `WebpConverter`), and `ImageConverterTool`.
- **Result:** Opening `8+` lightweight tools beyond the `6`-tab warm DOM mount cache preserves user inputs, selected configurations, and file queues cleanly when returning to evicted tabs without touching `localStorage` or leaking Object URLs.
