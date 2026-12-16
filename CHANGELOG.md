# Changelog

All notable changes to **N1** are documented in this file.

## [2.0.0-phase11] — 2026-12-16 (Branch: `n1-v2`)

### Added & Verified
- **Canonical N1 File Studio (`/studio/file`)**: Pure browser-local file suite (`0` new npm dependencies) supporting batch rename previews/collision numbering/ZIP+CSV export, `fflate` safe ZIP creation & Central Directory inspection/extraction blocking `..` traversal & `>250 MB`/`>100:1` bombs, folder/extension breakdown, exact byte-size + SHA-256 duplicates, streaming SHA-256/512 verification & binary compare, type/date/size/pattern organization planner, UTF-8/UTF-16 BOM + LF/CRLF converter, Web Crypto `AES-256-GCM` + `PBKDF2-SHA-256` (`210,000` iters) file encryption, `studio.file.*` adapters, and Command Center/Sidebar/Dashboard/Lens/Clipboard/Activity integrations. Verified `5/5` targeted unit tests (`phase11-file-studio.test.ts`), `typecheck`, lints, `56/56` build routes (`105 kB` shared / `107 kB` `/studio/file`), `3/3` focused E2E tests (`phase11-file-studio.spec.ts`), and `3` visual screenshots (`docs/n1-v2/PHASE_11_REPORT.md`).

## [2.0.0-phase10] — 2026-12-16 (Branch: `n1-v2`)

### Added & Verified
- **Canonical N1 Developer Studio (`/studio/developer`)**: Six-module developer workbench (`Data Studio`, `Code Sandbox`, `API Client`, `SQLite Studio`, `Utilities`, `Visualize & Git`) preserving all `32` `TOOL_REGISTRY` utilities with lazy-loaded syntax editor (`CodeEditorSurface`), desktop rail, and mobile bottom bar/sheet.
- **Data Studio & Worker Bounds**: Added JSON format/minify/tree/path/structural diff/TS interface gen, safe YAML (`js-yaml@5.6.0` `CORE_SCHEMA`), TOML (`smol-toml@1.9.1`), auto-delimiter CSV + formula-injection protection, XXE-blocking XML validator, and Blob Worker offload (`1 MB`: `13.6 ms`, `10 MB`: `69.7 ms`).
- **Isolated Code Sandbox, API Client & Self-Hosted SQLite WASM**: Opaque `null`-origin `<iframe sandbox="allow-scripts">` with strict CSP & verified `postMessage` bridge; visibly network-dependent browser `fetch` client with RAM-only auth, cancellation/timeout, non-executing cURL import/export, and CORS diagnostics; and self-hosted `/workers/worker.sql-wasm.js` + `/workers/sql-wasm.wasm` (`sql.js@1.17.0`) SQLite 3 playground (`5,000` rows in `61.6 ms`).
- **Utilities, Visualization & Verification**: Added JWT unverified warning banner (`Utilities` + `JwtDecoderTool.tsx`), Web Crypto password/UUID/SHA tools, `diff@9.0.0`, `.env` diff secret masking, structured log analyzer, strict sanitized Mermaid (`mermaid@12.4.1`, `htmlLabels: false` + DOMPurify), CSS gradient builder, color/WCAG palette, Git cheat sheet, and `studio.dev.*` adapters. Verified `pnpm typecheck`, lints, `463/463` unit/integration tests, `55/55` build routes (`105 kB` shared / `107 kB` `/studio/developer`), `107/107` Playwright E2E scenarios, cross-browser, and `320px–3840px` checks (`docs/n1-v2/PHASE_10_REPORT.md`).

## [2.0.0-phase09] — 2026-12-16 (Branch: `n1-v2`)

### Added & Verified
- **Canonical N1 PDF Studio (`/studio/pdf`)**: Multi-page browser-local PDF workspace preserving `/tools/jpg-to-pdf` and `32` `TOOL_REGISTRY` utilities with virtualized thumbnails rail, neutral stage viewer, `40%–240%` zoom/pan, `7` desktop inspector modes, and responsive `< 1024px` bottom dock + sheet controls.
- **Lazy `pdfjs-dist@4.10.38` Self-Hosted Worker**: Added `public/workers/pdf.worker.min.mjs` with `isEvalSupported: false`, `disableAutoFetch: true`, and `canvas: false` webpack alias (zero external CDN requests).
- **Non-Destructive Organization, Conversion & Editing**: Merge, split-to-ZIP (`fflate`), range validation, page reorder/rotate/blank/duplicate/delete, image-to-PDF (`JPG`/`PNG`/`WebP`/`BMP`/`HEIC`/`SVG`), PDF-to-image (`PNG`/`JPEG`/`WebP`), embedded TXT/JSON extraction (with Phase 12 OCR detection warning), lossless object-stream vs. opt-in raster compression reporting real size deltas, overlays/signatures/headers/footers/watermarks, and metadata sanitization.
- **Platform Integration & Verification**: Registered `6` `studio.pdf.*` operation adapters on `N1ProcessingEngine`, `8` Command Center commands, handoffs from `JpgToPdfTool`, N1 Lens, Smart Clipboard, and N1 Activity. Verified `pnpm typecheck`, lints, `455/455` unit/integration tests, `54/54` build routes (`103 kB` shared / `105 kB` `/studio/pdf`), `102/102` Playwright E2E scenarios, cross-browser (`Chromium`/`Firefox`/`WebKit`), `320px–3840px` + `125%–200%` zoom, and `10p`/`100p`/`250p` benchmarks (`docs/n1-v2/PHASE_09_REPORT.md`).

## [2.0.0-phase08] — 2026-12-16 (Branch: `n1-v2`)
### Added
- **Professional N1 Image Studio (`apps/web/src/lib/image-studio/`, `apps/web/src/components/image-studio/`, `/studio/image`):** Built a modular, 100% browser-local Image Studio (`1.57 kB` route / `105 kB` First Load JS, `0` new npm runtime packages) integrated with **Sidebar**, **Command Center** (`8` commands), **Dashboard**, **Tools**, **Image Converter**, **N1 Lens**, **N1 Clipboard**, and **N1 Activity** (`studio.image.*` operations on `N1ProcessingEngine` without altering canonical `32`-tool `TOOLS` count).
- **Non-Destructive Pipeline & Advanced Features:** Versioned `EditRecipe` v1 (`30`-step `EditHistoryStack` Undo/Redo, 8 canonical ordered stages), Before/After **Edited / Split / 2-Up / Original** stage comparisons, zoom/pan/grid/eyedropper, crop/rotate/straighten/flip, resize/resampling/letterbox, explicit RGBA tonal adjustments (`Exposure`, `Brightness`, `Contrast`, `Shadows`, `Highlights`, `Warmth`, `Vibrance`, `Gamma`, `Sharpen`, `Blur`, `Grayscale`, `Sepia`, `Invert`), bounded 7-step binary-search target-KB compression, normalized text/image/tiled watermarks, permanent alpha-255 opaque redaction + forced `strip-all` metadata privacy lock, SVG XXE/script/external-URL guard (`validateSvgSafety`), pure-TypeScript ICO encoder (`<= 256×256`), separated exact `SHA-256` vs `64`-bit `dHash` visual similarity grouping, median-cut palette extraction, deterministic `2/3/4/custom` collage builder, sanitized `fflate` ZIP export, and dedicated `< 1024px` Mobile Bottom Dock & Sheet Drawer.
- **SEC-10 Board Kick Hardening & SEC-08 Query-Token Deprecation (`apps/api`, `packages/shared`, `packages/validation`, `apps/web/src/lib/board-client.ts`):** Added server-issued HMAC-SHA256 `participantToken` credentials (`bp_*`, `x-board-participant-token`) with salted IP kick persistence & socket identity-swap defense, plus `X-N1-Deprecated-Auth: query-token` warnings while stripping client URL query credentials.
- **Phase 07 Regression Flake Remediation & Benchmarks:** Fixed `CronParserTool` hydration timing (`data-hydrated`) and `useRenderActivity` immediate scroll bounds sync, added `12` Phase 08 unit/integration tests (`phase08-sec10-board-kick.test.ts` + `phase08-image-studio.test.ts`), `3` E2E workflows (`phase08-image-studio.spec.ts`), `6` technical docs (`PHASE_08_REPORT.md`, `IMAGE_STUDIO.md`, `IMAGE_CODEC_MATRIX.md`, `IMAGE_EDIT_PIPELINE.md`, `IMAGE_PRIVACY.md`, `IMAGE_BENCHMARKS.md`), and `13` verified screenshots (`docs/screenshots/n1-v2-phase08/`).

### Changed
- **Batch Scale & Telemetry Polish (`studio-store.ts`, `activity-manager.ts`):** Replaced in-place `assets.push` mutations during import with immutable updates so filmstrips refresh immediately, prevented mid-render thumbnail `blob:` eviction (`MAX_CACHED_THUMBNAILS=96 > VIRTUAL_WINDOW=60`), rendered crisp monospace badges for raw HEIC/TIFF tiles, and suppressed noisy per-item `studio.image.process` batch completion toast floods while preserving errors and detached job alerts.

### Verification
- Post-final-edit checks (`pnpm typecheck`, root & web `lint`, **447 / 447** sequential tests across `33` files, **53 / 53** Next.js routes at `103 kB` shared First Load JS, **100 / 100** full Playwright E2E scenarios in `5.5m` with `0` retries, Chromium/Firefox/WebKit smoke, `320px–3840px` + `125%–200%` zoom `0 px` overflow, and realistic **`10 × 12 MP`** [`7.72s`] & **`100 × 12 MP`** [`27.21s`, `+0.0 MB` JS heap growth] verified ZIP benchmarks with `0` console errors and `0` network uploads) are recorded canonically in [docs/n1-v2/PHASE_08_REPORT.md](docs/n1-v2/PHASE_08_REPORT.md).

## [2.0.0-phase07] — 2026-12-11 (Branch: `n1-v2`)
### Added
- **N1 Lens — Universal Local File Inspector (`apps/web/src/lib/inspection/`, `apps/web/src/components/inspection/`, `/inspect`):** Built client-side magic-byte format detection (`<= 64 KB`, `Extension Mismatch` & malformed warnings), EXIF/dimension/RGBA-RAM image inspection, lazy `pdf-lib` PDF inspection, unextracted ZIP/TAR traversal & compression-ratio checks, XML/binary `.AAE` plist & companion matching, bounded safe text/JSON/XML (DTD guard)/CSV views, sandboxed `<img>`/`textContent` previews (zero inline `<svg>` injection), CWE-1236-safe CSV & opt-in sensitive exports, and dedicated `file-hash.worker.ts` streaming simultaneous SHA-256 + SHA-512 in `1 MB` chunks (`Uint32Array` optimization) with `AbortSignal` cancellation & `DUP-N` grouping.
- **N1 Clipboard — Session-Only Smart Shelf (`apps/web/src/lib/clipboard/`, `ClipboardDrawer.tsx`):** Added `N1ClipboardStore` (`25` items / `120 MB` session RAM, zero `localStorage` persistence, zero background system clipboard polling), automatic heuristic flagging & masking (`JWT`, `PEM`, API tokens, GPS), click-only system paste + `+ Manual Paste` fallback, and typed `Open Tab →` / `Inspect in Lens` actions.
- **N1 Activity — Background Task Manager (`apps/web/src/lib/activity/`, `ActivityDrawer.tsx`, `GlobalServicesShell.tsx`):** Extended `N1ProcessingEngine` / `ProcessingJobStore` (`supportsPause`/`waitIfPaused()`, real unit ETA, `retryJob()`, `detachOwnerJobs()`, `attachOutputAssets()`) with live `ActivityDrawer` controls (`Download`, `+ Shelf`, `Inspect Output`, `Open Origin`, expandable error details, `Clean Temp Assets`), deduplicated transition toasts, and `"Continue in Background & Close"` tab guards inside `WorkspaceShell.tsx`.
- **Typed Asset Handoffs & Full 32-Tool State Persistence (`apps/web/src/lib/handoff/`, `useWorkspaceScopedState`):** Connected `N1HandoffStore` (`handoffStore`, `useIncomingToolHandoff`) via refcounted `sharedAssetStore` assets and wired `useWorkspaceScopedState` across all remaining `25` utilities (`32 / 32` registered tools total), eliminating Phase 06's `6`-tab eviction loss with clean Object URL revocation.
- **Phase 07 Tests, Commands & Documentation:** Added `8` global commands (`lens.open`, `clipboard.*`, `activity.*`) to `N1CommandRegistry`, `10` unit tests (`phase07-lens-clipboard-activity.test.ts`), `4` E2E specs (`phase07-lens-clipboard-activity.spec.ts`), `5` docs (`PHASE_07_REPORT.md`, `FILE_INSPECTOR.md`, `SMART_CLIPBOARD.md`, `TASK_MANAGER.md`, `ASSET_HANDOFFS.md`), and `8` verified screenshots in `docs/screenshots/n1-v2-phase07/`.

### Verification
- Post-final-edit checks (`435/435` sequential tests across `31` files, `52/52` built Next.js routes at `103 kB` shared First Load JS, `4/4` Phase 07 E2E specs, Chromium/Firefox/WebKit smoke, `22` width + `3` zoom checks `maxOverflowPx: 0`, and `42 ms` `1 MB` Worker hashing) are recorded canonically in [docs/n1-v2/PHASE_07_REPORT.md](docs/n1-v2/PHASE_07_REPORT.md).

## [2.0.0-phase06] — 2026-12-11 (Branch: `n1-v2`)
### Added
- **Typed Command Registry & Global Command Center (`apps/web/src/lib/commands/`, `CommandCenterDialog.tsx`, `CommandPalette.tsx`):** Centralized `N1CommandRegistry` deriving all `32` tools dynamically from `TOOL_REGISTRY` plus workspace, dashboard, pillar navigation, appearance, graphics quality, and auth-gated admin commands. Lazy-loaded `CommandCenterDialog` supports `Ctrl+K` / `Cmd+K`, fuzzy/alias ranking, recent commands, favorite prioritization, inline confirmation for destructive actions, and `+ Tab` / `Split` / `Open` secondary execution.
- **Multi-Tool Workspace (`apps/web/src/lib/workspace/`, `WorkspaceShell.tsx`, `WorkspaceToolLauncherModal.tsx`, `/workspace`):** Implemented session-memory `N1WorkspaceStore` (`maxTabs: 12`, `maxHeavyTabs: 3`, `maxWarmLightweightMounts: 6`), horizontal/vertical split panes, `isNarrowPane` stacking, `WorkspaceInstanceProvider` + `useWorkspaceScopedState` (enabling independent duplicate tabs and preserving state across tab switches in `JsonFormatterTool`, `Base64Tool`, `WordCounterTool`, `PercentageCalculatorTool`, `CronParserTool`, `RegexTesterTool`, `MarkdownFormatterTool`, and `ImageConverterTool`), `processingEngine.getOwnerJobState(ownerId)` active-job close guard, and responsive mobile tab switcher sheet.
- **Customizable Personal Dashboard & Tool Collections (`apps/web/src/lib/preferences/`, `DashboardShell.tsx`, `/dashboard`):** Added versioned `localStorage` stores for dashboard widgets (`n1_dashboard_config_v1` with `7` real data-backed widgets, edit mode reorder/drag/pin/resize/hide/density/reset, and corrupt-JSON recovery), user-defined tool collections (`n1_tool_collections_v1` CRUD + starter presets), and unified `useActivityPreferences()` single source of truth for Favorites, Recents, and history opt-out across Sidebar, Portal Dock, Tools Catalog, Tool Layout, Command Center, and Dashboard.
- **Phase 06 Verification & Documentation:** Added `3` unit suites (`phase06-workspace-commands.test.ts`), `4` E2E specs (`phase06-workspace-dashboard.spec.ts`), created `PHASE_06_REPORT.md`, `WORKSPACE_ARCHITECTURE.md`, `COMMAND_REGISTRY.md`, and `DASHBOARD_CUSTOMIZATION.md`, and captured `9` verified screenshots under `docs/screenshots/n1-v2-phase06/`.

### Changed
- **Unified Navigation & Shell Triggers (`AppSidebar.tsx`, `Navbar.tsx`, `PortalQuickStudioDock.tsx`, `ToolLayout.tsx`, `app/tools/page.tsx`):** Added direct `/workspace` and `/dashboard` navigation links, standardized `Ctrl+K` / `Cmd+K` globally without stealing focus from editable inputs (removing `/tools` local `Ctrl+K` hijack), and kept standalone `/tools/[slug]` SSR-safe.
- **Verification:** Post-final-edit checks (`425/425` sequential unit/integration tests across `30` files, `51/51` built Next.js routes, `93/93` Playwright E2E tests, `48` viewport/zoom checks across `320px–3840px` with `0` overflow, and Chromium/Firefox/WebKit smoke) are recorded canonically in [docs/n1-v2/PHASE_06_REPORT.md](docs/n1-v2/PHASE_06_REPORT.md).

## [2.0.0-phase05] — 2026-12-11 (Branch: `n1-v2`)
### Added
- **Typed Tool & Operation Registry (`apps/web/src/types/tool.ts`, `apps/web/src/lib/tools/registry.ts`):** Defined typed capabilities, browser requirements, resource classes, and offline guarantees across all `32` client utilities and `34` registered operations (including `qr-generator` -> `qr-code-generator` alias resolution and `createInlineOperationAdapter`).
- **Shared Client Processing Infrastructure (`apps/web/src/lib/processing/`):** Implemented `N1ProcessingEngine`, `ProcessingJobStore` (with `attemptId` stale-completion guards), `AdaptiveJobScheduler`, `SharedWorkerPool`, `SharedAssetStore` (refcounted OPFS + IndexedDB + RAM fallback with orphan cleanup), `resourceLifecycle`, `capability-detector.ts`, `resource-budget.ts`, sanitized error normalization, and `workload-coordinator.ts` graphics yielding ([PROCESSING_ENGINE.md](docs/n1-v2/PROCESSING_ENGINE.md), [WORKER_ARCHITECTURE.md](docs/n1-v2/WORKER_ARCHITECTURE.md)).
- **Live Processing Diagnostics Panel (`ProcessingDiagnosticsPanel.tsx`, `/design-system`):** Mounted inside the Spatial & 3D Quality tab with live Worker/Job/Asset/URL counters, capability badges, `Auto Resource Management`, `Low-Memory Mode`, Concurrency slider (`Switch.tsx` updated with `aria-label` forwarding), and one-click inactive temporary asset cleanup.
- **Phase 05 Verification & Documentation:** Added `phase05-processing-engine.test.ts` (`6` unit tests) and `phase05-performance.spec.ts` (`4` E2E tests), created `PHASE_05_REPORT.md`, `PROCESSING_ENGINE.md`, `WORKER_ARCHITECTURE.md`, `PERFORMANCE_BENCHMARKS.md`, and `TOOL_REGISTRY.md`, and saved `4` verified screenshots in `docs/screenshots/n1-v2-phase05/`.

### Changed
- **Authoritative Roadmap Reconciliation (`docs/n1-v2/ROADMAP.md`, `apps/web/src/app/tools/page.tsx`):** Aligned governance docs and upcoming Studio labels with the finalized 20-phase / 22-feature schedule.
- **Per-Tool Bundle Splitting (`ToolRunner.tsx` & standalone tools):** Extracted `CronParserTool`, `RegexTesterTool`, `MarkdownFormatterTool`, `JpgToPdfTool`, `QrGeneratorTool`, and `ImageMetadataTool` into standalone lazy modules (`next/dynamic` + `ToolChunkErrorBoundary` retry + `ssr: false` on file-input media tools + `min-h-[380px] sm:min-h-[420px]` skeletons), cutting `/tools/[slug]` First Load JS from `401 kB` -> `123 kB`.
- **Universal Image Converter Migration (`ImageConverterTool.tsx`, `worker-pool.ts`, `memory-manager.ts`, `adapter.ts`, `Modals.tsx`, `QueueList.tsx`, `download-manager.ts`):** Migrated batch & ZIP orchestration onto `processingEngine`, bounded `QueueList` thumbnail workers (`<= 2`, `1` in Low-Memory Mode), shared `BeforeAfterModal` pool + abort controller cleanup, and added `AbortSignal` support to `buildStreamingZipArchives`.
- **Verification:** Post-final-edit checks and measured cold/warm + batch benchmarks are recorded canonically in [docs/n1-v2/PHASE_05_REPORT.md](docs/n1-v2/PHASE_05_REPORT.md).

## [2.0.0-phase04] — 2026-12-10 (Branch: `n1-v2`)
### Added
- **Adaptive 6-Mode Application Shell (`apps/web/src/components/shell/`, `SiteShell.tsx`, `Navbar.tsx`, `layout.tsx`):** Added `ShellProvider` & `shell-mode.ts` (`portal`, `workspace`, `tool-workspace`, `board-fullscreen`, `duel-focused`, `admin`), collapsible desktop `AppSidebar` (`236px`/`68px`, persisted via `n1-sidebar-collapsed`, compact-by-default on `1024px–1279px` laptops, Quick Tools favorites/recents, Search `⌘K`, Theme, UI/3D & Admin links), safe-area/keyboard/landscape-aware `MobileBottomNav`, `WorkspaceContainer`, `AdaptiveSplitPane`, and `CollapsiblePanel`.
- **Bidirectional Portal & Spatial Core Synchronization (`apps/web/src/app/page.tsx`, `N1SpatialCore.tsx`, `PortalQuickStudioDock.tsx`):** Connected `N1SpatialCore` controlled selection state cleanly with an inline Quick Studio preview bar and live Favorites/Recent utilities strip (`LCP 212 ms`, `CLS 0.0002`).
- **Tools Workbench & Workspace Enhancements (`tools/page.tsx`, `ToolCard.tsx`, `ToolLayout.tsx`, `ImageConverterTool.tsx`):** Added compact Tools workbench header, live `Showing X of 32` filter count, `Clear` reset, persisted `Grid / List` toggle (`n1_tools_view_mode`), honest `Upcoming N1 Studios (Phases 11–14 · Planned)` strip, `All Tools` back button + Favorite star toggle in `ToolLayout`, `pb-24 lg:pb-6` bottom sticky bar clearance in `ImageConverterTool`, and migrated remaining dark-only accent classes (`ToolCard`, `QueueList`, `DeveloperTools`, `TextTools`, `CalculatorTools`, `ImagePdfTools`) to semantic Light/Dark `n1-*` tokens.
- **Tests & Documentation (`phase04-adaptive-shell.test.ts`, `phase04-adaptive-shell.spec.ts`):** Added `4` unit/SSR checks and `6` Playwright E2E specs, created `APP_SHELL.md`, `RESPONSIVE_ARCHITECTURE.md`, and `PHASE_04_REPORT.md`, and saved `12` verified visual captures under `docs/screenshots/n1-v2-phase04/`.

### Changed
- **Root Containment & Mobile Input Zoom Protection (`globals.css`, `drop/`, `board/`, `duel/`):** Switched root `html, body` from `overflow-x: hidden` to `overflow-x: clip` to preserve `position: sticky`, upgraded key form inputs to `text-base sm:text-sm`, clarified `Server-Mediated Ephemeral` Drop staging copy, and added `break-words` / `whitespace-pre-wrap` wrapping inside `DuelArena`.
- **Admin Console Dual-Theme Overhaul (`/admin`, `/admin/login`):** Migrated `/admin` completely off hardcoded dark backgrounds/text onto Mineral Paper Light & Precision Obsidian Dark semantic `n1-*` tokens, removed `-mt-24 -mb-16` offsets cleanly via `admin` shell mode, added `← Portal` + Theme switcher, and upgraded tabs to `role="tablist"`/`role="tab"`.

### Verification
- Verified `0` TypeScript & lint errors, **416 / 416** sequential unit/integration tests (`28` files: `43` validation, `260` api, `113` web), **49 / 49** built Next.js routes (`103 kB` shared First Load JS unchanged), **85 / 85** Chromium Playwright E2E scenarios (`3.4m`), cross-browser verification across **Chromium, Firefox (`155.0`), and WebKit (`26.6`)**, `maxOverflowPx: 0` across **21 viewports (`320px–3840px` + landscape)** and `125%–200%` zoom, and measured Web Vitals (`LCP 212ms`, `CLS 0.0002` on `/`).

## [2.0.0-phase03] — 2026-12-10 (Branch: `n1-v2`)
### Added
- **Adaptive Graphics Quality Controller (`apps/web/src/lib/graphics/`, `GraphicsProvider.tsx`, `useGraphicsQuality.ts`, `useRenderActivity.ts`):** Implemented 5 effective quality tiers (`ultra`, `high`, `balanced`, `low`, `reduced-motion`) plus `auto` capability adaptation, OS `prefers-reduced-motion` priority, frame-duration hysteresis & cooldown anti-oscillation, offscreen `IntersectionObserver` suspension, hidden-tab pausing, and `localStorage` (`n1-graphics-quality`) persistence.
- **N1 Spatial Core 3D Experience (`N1SpatialCore.tsx`, `SpatialCoreCanvas.tsx`, `SceneErrorBoundary.tsx`, `SceneFallback.tsx`, `ThemeAwareLighting.tsx`, `shaders.ts`):** Lazy-loaded (`next/dynamic`, `ssr: false`) React Three Fiber (`9.8.2`) + Three.js (`0.187.0`) sculptural centerpiece derived from N1's `[N|1]` frame with sharp faceted crystal core, 4 interactive pillar nodes (`Drop`, `Board`, `Duel`, `Tools`), portable GLSL harmonic grid shader, Obsidian Dark vs Mineral Paper Light materials/lighting, runtime `webglcontextlost` recovery, zero-leak `SceneResourceRegistry` disposal, and immediate `PortalSpatialAperture` SVG fallback.
- **Motion Engine & Pillar Effects (`MotionProvider.tsx`, `PageTransition.tsx`, `MotionPrimitives.tsx`, `DropTransferVisual.tsx`):** Integrated `motion 15.0.2` (`LazyMotion` + `MotionConfig reducedMotion="user"` + `motion/react-m` proxies), non-blocking route transitions, spring interaction primitives (`MotionReveal`, `InteractiveSurface`, `AnimatedPillIndicator`), honest Drop transfer conduit (`DropTransferVisual`), authoritative Duel score animations, and computational `workload-coordinator.ts` wired into `ImageConverterTool.tsx`.
- **User Graphics Settings & `/design-system` Showcase Extensions (`GraphicsSettingsControl.tsx`, `/design-system`):** Added accessible Navbar popover & full panel controls showing selected vs effective quality tier, reduction reasons, WebGL status, worker yield simulator, and fallback previews.
- **Tests & Documentation (`phase03-graphics-motion.test.ts`, `phase03-spatial-motion.spec.ts`):** Added `11` unit/SSR/shader/disposal tests and `7` Playwright E2E scenarios, created `GRAPHICS_ENGINE.md`, `MOTION_SYSTEM.md`, and `PHASE_03_REPORT.md`, and captured `6` Phase 03 visual screenshots in `docs/screenshots/n1-v2-phase03/`.

### Changed
- **Portal Layout Stability (`apps/web/src/app/page.tsx`):** Repositioned `FirstUseGuide` cleanly below the Hero divider so initial homepage layout remains anchored above the fold (`CLS` improved from `0.1425` to `0.0323`).

### Verification
- Verified `0` TypeScript & lint errors, **412 / 412** sequential unit/integration tests (`27` files), **49 / 49** built Next.js routes (`103 kB` shared First Load JS & `400 kB` `/tools/[slug]`, `+0 kB`), **79 / 79** Playwright E2E scenarios (`1.7m`), `161` multi-viewport/zoom checks (`320px–3840px`, `125%–200%` zoom, `LCP 192ms`, `CLS 0.0323`, `60 FPS` Chromium WebGL sampled).

## [2.0.0-phase02] — 2026-12-10 (Branch: `n1-v2`)
### Added
- **Brand & Original Vector Graphics (`apps/web/src/components/brand/`, `apps/web/public/`):** Original `BrandLogo` & `BrandMark` (`auto`, `dark`, `light`, `monochrome`, `high-contrast` across `default`, `drop`, `board`, `duel`, `tools`), vector `favicon.svg` (`668 B`), `icon.svg` (`691 B`), and custom `PortalHeroGraphic`, `PillarMotif`, `EmptyIllustration`, and `SubtleGridBackdrop` SVGs.
- **Bundled Local Variable Typography (`apps/web/src/fonts/`):** Self-hosted variable WOFF2 assets (`Plus Jakarta Sans` `27.3 KB`, `Space Grotesk` `22.3 KB`, `JetBrains Mono` `40.4 KB` — `87.9 KB` total, SIL OFL 1.1) via `next/font/local` with zero external CDN requests.
- **Shared Component & Motion Libraries (`apps/web/src/components/ui/`, `apps/web/src/lib/motion.ts`):** Expanded shared exports to `27` semantic primitives (including `Switch`, `ChoiceControl`, `Slider`, `DropdownMenu`, `Tooltip`, `Sheet`, `StatusIndicator`, `ResponsiveTable`, `WorkspacePanel`, `SiteShell`) plus shared CSS transform/opacity motion tokens respecting `prefers-reduced-motion`.
- **Interactive `/design-system` Showcase (`apps/web/src/app/design-system/page.tsx`):** Rebuilt live showcase using real production primitives with Dark/Light/System switcher, vector gallery, typography specimen, token contrast audit, and `320px` tab compatibility.
- **Verification Suites & Documentation:** Added `apps/web/tests/phase02-design-system.test.ts` (`11` unit/contrast/SSR tests) and `tests/e2e/phase02-design-system.spec.ts` (`4` E2E specs), `docs/n1-v2/BRAND_ASSETS.md`, `docs/n1-v2/PHASE_02_REPORT.md`, and `16` verified PNG screenshots in `docs/screenshots/n1-v2-phase02/`.

### Changed
- **Separately Crafted Dark & Light Semantic Themes (`packages/config/src/theme.ts`, `apps/web/src/app/globals.css`, `apps/web/tailwind.config.ts`):** Replaced ad-hoc colors with separated `Precision Obsidian` Dark (`#080a10` / `#0e111b`) and `Warm Mineral Paper` Light (`#f8f7f4` / `#ffffff`) semantic CSS custom properties, anti-flash `<script>` + `colorScheme` initialization, and WCAG AA foreground contrast (`>= 4.5:1`).
- **Full Screen Theme & Token Migration:** Migrated Portal (`/`), `FirstUseGuide`, Drop (`/drop`, `/drop/success/[code]`, `/d/[code]`, `RecentDropsDrawer`, `ExpiryUrgencyCard`, `ShareSheet`), Study Board (`/board`, `/board/[code]`, canvas grid & Light stroke contrast adaptation, `SiteShell` hiding `<Footer />` in fullscreen rooms), Quably Duel (`/duel`, `/duel/[code]`, `DuelLobby`, `DuelArena`, `DuelResults`), Tools (`/tools`, `ToolLayout`, `ToolCard`, `32` tools, `ImageConverterTool` + outlined native folder picker), and Admin Login (`/admin/login`) onto semantic `n1-*` tokens.

### Verification
- Verified `0` TypeScript errors, `0` root/web ESLint errors, **401 / 401** sequential unit/integration tests (`26` files), **49 / 49** built Next.js routes, **72 / 72** Playwright E2E scenarios (`1.6m`), and **207** Chromium viewport/zoom checks (`320px–3840px`, Dark & Light, `125%`/`150%`/`200%` zoom) with `0` console/page errors or horizontal overflow.

## [2.0.0-phase01] — 2026-12-09 (Branch: `n1-v2`)
### Security
- **SEC-01 (Quably Duel Token Separation & Hijack Defense):** Separated public `playerId`/`opponentId` from bearer `sessionToken`, excluded secrets from public REST/WS snapshots and logs, validated reconnects and host/opponent actions server-side, and serialized `SUBMIT_ANSWER` per room.
- **SEC-02 (Markdown XSS Remediation):** Replaced regex HTML injection in `MarkdownFormatterTool` with `marked` + `DOMPurify` strict sanitization (`apps/web/src/lib/markdown-safe.ts`).
- **SEC-03 (Study Board Authorization):** Enforced creator-token / participant editing checks on `PUT /api/board/rooms/:code/elements`, `POST /api/board/rooms/:code/clear`, and WebSocket `STOP_PRESENTING`/`VIEWPORT_SYNC`, synchronizing REST mutations to connected WS peers.
- **SEC-04 (Production Environment Fail-Fast):** Removed hardcoded insecure secret fallbacks in `NODE_ENV=production` (`apps/api/src/config/env.ts`) and updated `.env.example`.
- **SEC-05 (Protected Metrics):** Required `requireAdminAuth` on `/health/metrics` while preserving public `GET /health` liveness probes.
- **SEC-06 & SEC-07–09 (Uploads, Proxy Trust, Admin ReDoS & CORS):** Closed `< 4`-byte `.txt` signature/control/UTF-8 bypass in `magic-bytes.ts`, enabled Express `trust proxy`, escaped `$regex` filters in `listDrops`, validated ObjectIds on report status updates, fixed `totalBytesStored` drift on admin delete, and added `PATCH` + `x-admin-key`/`x-view-token`/`x-owner-token`/`x-creator-token` to CORS.

### Fixed
- **Monorepo Environment Routing:** Updated `apps/web/next.config.mjs` and `apps/web/src/lib/env.ts` to resolve root `.env*` deterministically across `next dev`, `next build && next start`, and Vercel deployments; eliminated unnecessary unauthenticated `/api/admin/auth/me` probes on `/admin/login`.
- **Study Board Responsive & Canvas Sync:** Kept `Share` visible across `320px–3840px` (`BoardHeader.tsx`), stacked mobile/tablet Zoom dock cleanly (`BoardToolbar.tsx`), fixed `"View Only"` badge visibility, added `CLAIM_HOST` Zod validation, persisted `ELEMENT_CHANGE`, replaced idle 60fps rAF loop with event-driven dirty rendering (`BoardCanvas.tsx`), exported freehand strokes & arrows in SVG (`board-export.ts`), and replaced `alert()`/`confirm()` with non-blocking React dialogs/toasts.
- **Quably Duel Reliability:** Added `activeRooms` cleanup, disconnect/reconnect/timer grace handling, single-settlement finality guard against duplicate/conflicting forfeit events, and accessible `<button aria-expanded>` accordions.
- **Tools Correctness, Hydration & Cleanup:** Added isolated Worker `regex-runner.ts` (zero-width advance + 500ms timeout + 1,000-match cap), genuine `cron-parser` + `cronstrue` timezone/DST schedules (`cron-helper.ts`), accurate `pdf-lib` XObject natural dimensions & page sizes (`pdf-builder.ts`), URL revocation across image tools, worker offload in `BeforeAfterModal`, loop cleanup in `QueueList`, and SSR hydration fixes in `TimestampConverterTool`, `AgeCalculatorTool`, and `CronParserTool`.
- **Drop Staging & Burn Cleanup:** Enforced early `200MB` cumulative upload abort guard before staging exhaustion, fixed `res.once('finish', finalizeBurnedDrop)` race before piping multi-file burn-after-reading downloads, added `tmp/` cleanup sweep & `EXDEV` move fallback.
- **Responsive Shell & A11y:** Removed nested `<main>` landmarks, fixed `320px` clipping on `FirstUseGuide`, `JsonFormatterTool`, and `design-system` `Tabs`, enlarged Navbar touch targets, and added `prefers-reduced-motion` guards and Escape/focus restoration in `Modal`/`CommandPalette`.

### Verification
- Verified `390/390` sequential unit/integration tests across 2 consecutive runs, `0` typecheck/lint errors, `49/49` built routes, `68/68` Playwright E2E specs, `132` multi-viewport checks (`320px–3840px` + Dark/Light + landscape), and captured 12 screenshots in `docs/screenshots/n1-v2-phase01/`.

## [2.0.0-phase00] — 2026-12-09 (Branch: `n1-v2`)
### Added
- Created dedicated `n1-v2` development branch from verified baseline commit `d559746` (`main` untouched).
- Added permanent project governance & architecture documentation suite:
  - `AGENTS.md` and `docs/n1-v2/MASTER_DIRECTIVE.md`
  - `docs/n1-v2/ROADMAP.md` (20 development phases & 22 finalized N1 2.0 features)
  - `docs/n1-v2/ARCHITECTURE.md` (full verified backend/frontend/WS architecture, route inventory, dependency graph)
  - `docs/n1-v2/DESIGN_SYSTEM.md` (token audit & N1 2.0 adaptive 3D/motion/theme blueprint)
  - `docs/n1-v2/IMPLEMENTATION_STATUS.md` (module census & prioritized Phase 01 bug/debt backlog)
  - `docs/n1-v2/TEST_RESULTS.md` (complete baseline unit, API, lint, build, 61-spec E2E, and 252-check 16-viewport UI/perf measurements)
  - `docs/n1-v2/KNOWN_LIMITATIONS.md`
  - `docs/n1-v2/SECURITY.md` (security architecture & prioritized vulnerability findings)
  - `docs/n1-v2/DECISIONS.md` (ADRs covering branch safety, 3D/motion tech evaluation, WS scaling, and build/test tooling)
- Captured 75 empirical Playwright baseline screenshots across 16+ viewport widths (`320px`–`3840px`, portrait/landscape, dark/light) under `docs/screenshots/n1-v2-baseline/`.

### Changed
- Updated `README.md` to reflect the verified `1.0.x` codebase honestly (`32` tools including Image Converter, actual package versions, `bcryptjs` instead of `Argon2id`, `373` sequential unit/integration tests, and `n1-v2` preview workflow).

## [1.1.0] — 2026-12-09 (`main` @ `d559746`)
### Added
- **Universal Batch Image Converter (`/tools/image-converter`):**
  - 100% browser-local conversion supporting HEIC/HEIF (`heic-to`), JPG, PNG/APNG, WebP, AVIF (capability-gated), TIFF (`utif2`), GIF (Frame 1), verified 24/32-bit BMP encoder, and Apple `.AAE` sidecars.
  - Intelligent Apple AAE XML & `bplist00` parser, directory-prioritized matcher, manual linking, JSON metadata export, and opt-in experimental renderer.
  - Web Worker pool (`REQUEST_HEIC_BITMAP` RPC), OPFS disk cache fallback, virtualized List/Grid queue, Before/After slider, streaming/split ZIP (`fflate`), and File System Access directory writer.
  - Unit tests (`apps/web/tests/image-converter.test.ts`) and Playwright E2E suite (`tests/e2e/image-converter.spec.ts`).

## [1.0.0] — Baseline (`ba83249` and prior)
### Implemented
- **N1 Drop (`/drop`, `/drop/success/[code]`, `/d/[code]`):** Ephemeral file/text sharing, expiration worker, bcrypt password unlock tokens, burn-after-reading, owner deletion tokens, streaming ZIP downloads, QR share sheet.
- **Study Board (`/board`, `/board/[code]`):** Real-time WebSocket canvas (`/ws/board`), 9 academic templates, host/admin/kick controls, live chat, hand raise, reactions, PNG/SVG/JSON export, mobile dock redesign.
- **Quably Duel (`/duel`, `/duel/[code]`):** Real-time 1v1 technical quiz arena (`/ws/duel`) across 10 categories (53 banked questions), matchmaking queue, 60s server timer.
- **Developer Toolbox (`/tools`, `/tools/[slug]`):** 31 core client-side utilities + Command Palette (`Ctrl/Cmd+K`) + local Recent Drops drawer.
- **Admin Console (`/admin`, `/admin/login`):** Moderation dashboard for active drops, abuse reports, IP-hash blocklist, telemetry, and audit logs.
