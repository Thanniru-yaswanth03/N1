# N1 2.0 Architecture Decision Records (ADRs)

## ADR-001: Dedicated `n1-v2` Branch & Immutable Production Baseline (`main`)
- **Context:** Live production (`https://n1-pi-eight.vercel.app`) tracks `main` at commit `d559746`. Unfinished N1 2.0 refactors across 20 phases must never break production users.
- **Decision:** Keep `main` frozen at verified v1.1 (`d559746`) until release sign-off. Perform all Phase 00–19 work on branch `n1-v2` pushed to GitHub (`origin/n1-v2`) to leverage Vercel Preview deployments (`https://n1-git-n1-v2-yash-529d.vercel.app` or Vercel commit preview link).
- **Consequences:** Render backend (`render.yaml`) has no PR preview configuration and continues serving `main`; frontend N1 2.0 phases targeting API changes must remain backward-compatible until backend deployment or explicit promotion.

## ADR-002: Adaptive 3D & Motion Library Evaluation (Zero Install in Phase 00)
Evaluated free/open-source libraries against React `19.3.0`, Next.js `15.5.26`, bundle budget, tree-shaking, and license compatibility:

| Candidate | Version / Notes | Bundle Estimate (Min/Gzip) | License | Verdict & Rationale |
|---|---|---|---|---|
| **`motion` (formerly Framer Motion v12+)** | Supports React 19; includes `MotionConfig reducedMotion="user"` & lazy `LazyMotion` | ~18–32 kB gzipped w/ `LazyMotion` | MIT | **Recommended** for UI layout springs, drawers, modals, and accessible reduced-motion orchestration. Avoid installing duplicate `gsap` unless timeline scrubbing is needed later. |
| **`three` + `@react-three/fiber` v9 + `@react-three/drei`** | R3F v9 supports React 19; `@types/three` TS support | ~160–220 kB gzipped (must dynamic-import!) | MIT | **Recommended** strictly for lazy-loaded `next/dynamic({ ssr: false })` 3D scenes gated behind the `Ultra`/`High` Adaptive 3D Controller, leaving initial First Load JS unaffected (`~102 kB`). Avoid bundling heavyweight physics (`cannon`/`rapier`) or post-processing composer by default. |
| **Native CSS View Transitions API + CSS `@keyframes`** | Zero runtime dependency | `0 kB` | Web Standard | **Adopt alongside `motion`** for route transitions and simple hover/focus micro-interactions with automatic `@media (prefers-reduced-motion: reduce)` guards. |
| **GSAP** | Powerful imperative timelines, extra runtime | ~24–45 kB gzipped | Standard License (mostly free, non-OSS commercial edge clauses on some plugins) | **Skip for now** to keep 100% permissive MIT stack and avoid overlap with `motion` + WebGL shaders. |

*(Per Phase 00 rules, none of these packages are installed during Phase 00; installation begins selectively in Phase 03.)*

## ADR-003: Honest Cryptography Disclosure (`bcryptjs` vs Planned Argon2 Upgrade)
- **Context:** Historical docs (`README.md`, homepage copy) claimed drops use `Argon2id`, whereas `apps/api/src/security/passwords.ts` actually uses `bcryptjs` (`3.0.3`, 12 salt rounds).
- **Decision:** Immediately correct Phase 00 documentation and evaluate migrating or maintaining hardened `bcryptjs` / native `scrypt` / `argon2` during Phase 05 backend hardening without breaking existing stored `bcrypt` hashes (`$2a$`/`$2b$` verification fallback).

## ADR-004: Zero-Cost Pure Client-Side Tools Execution Policy
- **Context:** Image conversion (HEIC/AAE), compression, PDF manipulation, hashing, and formatting can incur heavy compute costs if hosted server-side.
- **Decision:** Keep all 32+ utilities strictly inside browser Web Workers, Canvas/`OffscreenCanvas`, Web Crypto, and OPFS. Never introduce paid cloud APIs or external SaaS conversion endpoints. Offload remaining heavy main-thread work (`BeforeAfterModal` HEIC decoding, `JpgToPdfTool`, `RegexTesterTool`) to the Worker infrastructure in Phases 11–13.

## ADR-005: Fix Root Monorepo `.env` Loading Asymmetric Between API & Web
- **Context:** `apps/api/src/config/env.ts` reads `../../.env`, whereas `apps/web/next.config.mjs` did not load monorepo root `.env`. As a result, production-mode `next build && next start` locally baked in `https://n1-api.onrender.com`, breaking local DB assertions in `critical-file`/`critical-text` E2E specs and emitting `401` on `/admin/login`.
- **Decision:** Schedule clean fix in Phase 01 in `apps/web/next.config.mjs` (or explicit Playwright test env wiring) while keeping production Vercel env vars strictly authoritative.

## ADR-006: Event-Driven Canvas & Bounded WebSocket State
- **Context:** `BoardCanvas` runs an unconditional 60fps `requestAnimationFrame` loop even when idle, and both `/ws/board` (`roomKickedUsers`) and `/ws/duel` (`activeRooms`) accumulate unbounded in-memory `Map` entries without process cleanup on room finish/expiry.
- **Decision:** Move `BoardCanvas` to dirty-flag invalidation rendering and implement deterministic room teardown on `finishMatch` and `ExpirationService` ticks in Phases 07–09. Add Redis adapter interface notes if horizontal API scaling is ever required beyond Render free tier.

## ADR-007: Phase 01 Client Tool Remediation Dependencies (`@n1/web`)
- **Context:** Phase 00 identified three critical/high client utility bugs: XSS-vulnerable custom regex Markdown rendering (`SEC-02`), fabricated static cron timestamps in `CronParserTool`, and invalid JPEG `/XObject` page-vs-pixel dimensions in `JpgToPdfTool`. Implementing compliant HTML sanitization, POSIX cron/DST timezone scheduling, and real multi-page PDF XObjects from scratch would introduce fragile security/spec edge cases.
- **Decision:** Evaluated and added five strictly zero-cost, MIT/Apache-compatible open-source runtime dependencies to `@n1/web` (`apps/web/package.json`), all React 19 + TypeScript compatible:

| Package | Version | License | Purpose | Impact Note |
|---|---|---|---|---|
| `dompurify` (+ `@types/dompurify`) | `3.5.1` | MPL-2.0 / Apache-2.0 | Strict DOM/HTML sanitization for Markdown preview | Eliminates `<script>`, `onerror=`, `javascript:` & `data:` XSS vectors cleanly. |
| `marked` | `18.4.1` | MIT | Spec-compliant GFM Markdown parser before DOMPurify | Replaces incomplete regex Markdown rules. |
| `cron-parser` | `5.10.7` | MIT | Real 5/6-field POSIX cron & IANA timezone/DST next-run computation | Replaces fake `now + i * 15m` output. |
| `cronstrue` | `3.66.0` | MIT | Deterministic human-readable cron descriptions | Zero paid APIs; supports multi-field ranges/steps cleanly. |
| `pdf-lib` | `1.17.1` | MIT | Standards-compliant PDF assembly & XObject embedding | Fixes image distortion/A4 dimension corruption across Portrait/Landscape pages. |

- **Consequences:** Shared First Load JS across routes shifted by only `+1 kB` (`102 kB -> 103 kB`); `/tools/[slug]` page bundle grew to `275 kB` (`399 kB` first load) while keeping `Home`, `Drop`, `Board`, `Duel`, and `Admin` routes light (`118–161 kB`). Zero external network API calls added; 100% browser-local execution preserved.

## ADR-008: Self-Hosted Variable WOFF2 Typography (`next/font/local`)
- **Context:** Phase 00 established that `Inter`/`Satoshi`/`JetBrains Mono` CSS declarations emitted zero loaded web fonts (`loadedFontsCount: 0`), falling back to OS system fonts. Installing large external font CDNs violates N1's zero-external-tracking/reliability standard.
- **Decision:** Bundle three SIL OFL 1.1 variable subset WOFF2 typefaces directly in `apps/web/src/fonts/` via `next/font/local`: **Plus Jakarta Sans** (`27.3 KB`), **Space Grotesk** (`22.3 KB`), and **JetBrains Mono** (`40.4 KB`), preserving `font-display: swap` and explicit OS fallbacks.
- **Consequences:** Total variable font weight is `87.9 KB` (`90,040 B`), shared First Load JS remains `103 kB`, and Playwright confirms `0` requests to `fonts.googleapis.com` / `fonts.gstatic.com` alongside `loadedFontsCount > 0` across all routes.

## ADR-009: Separately Crafted Dark (`Obsidian`) & Light (`Mineral Paper`) Semantic Tokens + Fullscreen `SiteShell`
- **Context:** Inverting dark colors creates washed-out pastels and unreadable Study Board/Duel/Markdown surfaces. Meanwhile, `<footer />` and `<main className="pt-24 pb-16">` previously rendered beneath transparent canvas surfaces inside `/board/[code]`.
- **Decision:** Separate `N1_PRIMITIVES`, `N1_SEMANTIC_TOKENS.dark`, and `N1_SEMANTIC_TOKENS.light` in `packages/config/src/theme.ts` mirrored to CSS variables in `apps/web/src/app/globals.css`, pair inline `<script>` anti-flash initialization with `documentElement.style.colorScheme`, adapt `BoardCanvas` dot grid and white/cyan/sticky strokes cleanly for Light Paper (`#f8f7f4`), and introduce `SiteShell` (`MainShell` + `SiteFooter`) so fullscreen Study Board rooms omit global top/bottom chrome while keeping a single `<main>`.
- **Consequences:** Mathematical WCAG AA (`>= 4.5:1`) contrast holds in both themes, `TextTools` Markdown preview uses `prose dark:prose-invert`, and switching themes via `ThemeProvider` stays pure client-side (`localStorage`) with zero extra backend requests.

## ADR-010: CSS Motion Foundations Ahead of Phase 03 Three.js Engine
- **Context:** Phase 02 forbids installing heavy WebGL/animation bundles prematurely while requiring consistent motion tokens and reduced-motion accessibility.
- **Decision:** Define duration/spring timing custom properties in `packages/config/src/theme.ts`, `globals.css`, and `apps/web/src/lib/motion.ts` (`0` new npm dependencies), pairing pure CSS transform/opacity transitions with `@media (prefers-reduced-motion: reduce)` overrides.
- **Consequences:** Zero extra bundle JS added in Phase 02 while creating a single token contract that Phase 03's Adaptive 3D Controller (`QualityContext`) will consume.

## ADR-011: React 19 Spatial Stack (`three 0.187.0` + `@react-three/fiber 9.8.2` + `motion 15.0.2`) Without Drei Overhead
- **Context:** Adding 3D and spring motion on React `19.3.0` / Next `15.5.26` must not bloat `/tools/[slug]` or introduce peer conflicts or proprietary dependencies.
- **Decision:** Install strictly MIT-licensed `three@0.187.0`, `@react-three/fiber@9.8.2`, `@types/three@0.187.0`, and `motion@15.0.2` in `@n1/web` (`packages/config` & API unchanged), skipping `@react-three/drei` to avoid pulling extra transient helper bundles when our custom geometric monolith, pointer tilt, lighting rig, and portable GLSL shader are lightweight and self-contained. Load `SpatialCoreCanvas` exclusively through `next/dynamic(..., { ssr: false })`, wrap `MotionProvider` with `LazyMotion` async `domAnimation`, use `motion/react-m` proxies in `MotionPrimitives`, and keep `ToolLayout` CSS-animated.
- **Consequences:** Initial `First Load JS shared by all` stays unchanged at `103 kB` and all `32` `/tools/[slug]` pages remain unchanged at `400 kB` (`0` Three.js bytes downloaded on `/tools/*`), while `SpatialCoreCanvas` lazy chunks (`951,398 B` uncompressed) stream only onto 3D views when permitted by capabilities and quality settings.

## ADR-012: Above-the-Fold Portal Hero Priority (`CLS < 0.1`)
- **Context:** Live Chromium `PerformanceObserver` measurements detected `CLS = 0.1425` on first-time `/` loads because `FirstUseGuide` hydrated client-side above the Hero banner and pushed primary Hero copy & `N1SpatialCore` down.
- **Decision:** Render `<FirstUseGuide />` cleanly below the Hero divider section in `apps/web/src/app/page.tsx` while keeping SSR `N1SpatialCore` inside a fixed `aspect-[4/3]` container backed immediately by `PortalSpatialAperture` SVG.
- **Consequences:** Measured Chromium `CLS` dropped from `0.1425` to `0.0323` (`<= 0.1` target) and `LCP` measured `192 ms` while keeping first-visit onboarding visible and dismissible.

## ADR-013: 6-Mode Adaptive Shell Without Duplicate Landmarks or Sticky Clipping (`Phase 04`)
- **Context:** Adding a collapsible desktop navigation sidebar (`AppSidebar`) and compact mobile bottom dock (`MobileBottomNav`) alongside existing `Navbar` routes risked duplicate `<nav>` landmarks in Playwright/screen-readers, breaking `position: sticky` if `overflow-x: hidden` stayed on `html/body`, and covering `ImageConverterTool` action bars or focused Duel/Board controls on narrow mobile screens.
- **Decision:** Introduce `ShellProvider` + `shell-mode.ts` (`portal`, `workspace`, `tool-workspace`, `board-fullscreen`, `duel-focused`, `admin`) so `AppSidebar`, `MobileBottomNav`, `Navbar`, `MainShell`, and `SiteFooter` share one canonical visibility and offset state; replace root `overflow-x: hidden` with `overflow-x: clip`; unmount `MobileBottomNav` on `>= 768px`, when mobile drawer or virtual keyboards are open, on `tool-workspace`, focused Duel/Board rooms, Admin, and `< 460px` landscape viewports; and unmount `Navbar`'s center `<nav>` on `lg+` whenever `AppSidebar` is rendered.
- **Consequences:** Every route preserves a single semantic `<main>`, `0 px` horizontal overflow across `320px–3840px` (`21` viewports + `125%–200%` zoom) on Chromium, Firefox, and WebKit, and unchanged shared bundle budgets (`103 kB` shared First Load JS).

## ADR-014: Per-Tool `next/dynamic` Splitting, Typed Tool Registry & Zero-Backend Shared Processing Engine (`Phase 05`)
- **Context:** Eager barrel imports in `ToolRunner.tsx` pushed `/tools/[slug]` First Load JS to `401 kB`, causing trivial utilities (`percentage-calculator`, `json-formatter`) to download unrelated PDF, cron, QR, and EXIF code while `ImageConverterTool` managed its own isolated Worker/URL state.
- **Decision:** Extract heavy standalone components out of `DeveloperTools.tsx`, `TextTools.tsx`, and `ImagePdfTools.tsx`; load all 32 utilities in `ToolRunner.tsx` via explicit static `next/dynamic` imports wrapped with `ToolChunkErrorBoundary`, `min-h-[380px] sm:min-h-[420px]` loading shells, and `ssr: false` on file-input media tools; introduce `apps/web/src/lib/tools/registry.ts`; and unify client batch processing on `apps/web/src/lib/processing/` (`N1ProcessingEngine`, `SharedWorkerPool`, `AdaptiveJobScheduler`, `SharedAssetStore`, `resourceLifecycle`) wired into `workload-coordinator.ts` with zero extra npm runtime dependencies.
- **Consequences:** `/tools/[slug]` First Load JS dropped **`401 kB` -> `123 kB` (`-69.3%`)** while shared JS stayed `103 kB`; full test/benchmark details and file-input SSR / 12 MP test boundaries are recorded in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

## ADR-015: Typed Command Registry, Session-Scoped Multi-Tool Workspace & Versioned Local Personalization (`Phase 06`)
- **Context:** Scaling N1 into a unified workspace (`/workspace`, `/dashboard`, `Ctrl+K`) risked bloated client command bundles, lost input or leaked Worker/ObjectURL handles when switching or closing tabs, conflicting `Ctrl+K` handlers (`/tools`), and scattered `localStorage` keys across Sidebar, Portal, and Catalog.
- **Decision:** Introduce a typed `N1CommandRegistry` deriving all `32` tools directly from `TOOL_REGISTRY` and lazy-load `CommandCenterDialog` behind the lightweight `CommandPalette` shell trigger (`Cmd/Ctrl+K`); manage tabs and split panes via `N1WorkspaceStore` (`maxTabs: 12`, `maxHeavyTabs: 3`, `maxWarmLightweightMounts: 6`) + `useWorkspaceScopedState` (`apps/web/src/lib/workspace/instance-state.tsx`) + `processingEngine.getOwnerJobState(ownerId)` active-job close guards; and centralize personal favorites/recents (`useActivityPreferences`), custom collections (`n1_tool_collections_v1`), and widget layout (`n1_dashboard_config_v1`) with corrupt-JSON recovery and zero external search/storage dependencies.
- **Consequences:** All `51` production routes build cleanly (`103 kB` shared First Load JS; `/workspace: 140 kB`; `/dashboard: 141 kB`), duplicate tool instances remain isolated without losing inputs on tab switches, and `425/425` unit/integration tests + `93/93` E2E tests pass (`PHASE_06_REPORT.md`).

## ADR-016: Session-Only Inter-Service Handoffs, Lazy Drawer Shell & 32-bit Worker SHA-512 (`Phase 07`)
- **Context:** Connecting **N1 Lens** (`/inspect`), **N1 Clipboard** (`25`-item/`120 MB` Smart Shelf), **N1 Activity** (`ProcessingJobStore` console), and **all 32 Workspace tools** risked keeping duplicate binary buffers in RAM, leaking sensitive tokens or filenames into URLs/`localStorage`, or stalling headless/mobile JS runtimes on `BigInt` SHA-512 loops.
- **Decision:** Centralize cross-service routing in `N1HandoffStore` (`apps/web/src/lib/handoff/`) using refcounted `sharedAssetStore` `assetId` handles and validated `TOOL_REGISTRY` slugs; connect the remaining `25` tools (`32 / 32` total) to `useWorkspaceScopedState`; mount `GlobalServicesShell` (`ClipboardDrawer` + `ActivityDrawer`) cleanly as lazy client drawers in `layout.tsx`; upgrade `N1ProcessingEngine` with cooperative `supportsPause`/`waitIfPaused`, `retryJob`, and `detachOwnerJobs`; and implement chunked `1 MB` `StreamingSha512` using preallocated 32-bit `(hi, lo)` `Uint32Array` arithmetic inside `file-hash.worker.ts`.
- **Consequences:** All `52` Next.js routes build with shared First Load JS unchanged at **`103 kB`** (`/inspect: 183 kB`), `1 MB` SHA-256 + SHA-512 Worker checksums finish in **`42 ms`**, `0` clipboard/file payloads touch `localStorage`, and `435/435` unit/integration tests + cross-browser (`Chromium`, `Firefox`, `WebKit`) + `320px–3840px` responsive audits pass (`PHASE_07_REPORT.md`).

## ADR-017: Zero-Dependency Modular Image Studio & Server-Authoritative Board Kicks (`Phase 08`)
- **Context:** Building a full-featured local Image Studio (`/studio/image`) risked inflating `TOOLS` (`32` tools) / shared JS bundles (`103 kB`), adding commercial or redundant libraries, causing thumbnail `blob:` churn or toast floods during 100-photo batches, or masking non-irreversible edits/metadata privacy. Meanwhile `SEC-10` Study Board participant-kick identity still relied on self-reported `clientId`, and two Playwright specs (`CronParser` hydration, `useRenderActivity` scroll trigger) exhibited timing sensitivity under monolithic runs.
- **Decision:** Keep all `32` `/tools/[slug]` utilities unchanged while building modular pure-TypeScript studio services under `apps/web/src/lib/image-studio/` (`0` new npm dependencies) lazy-loaded via `/studio/image` (`105 kB` First Load JS); enforce immutable `EditRecipe` (`30`-step Undo/Redo, 8-stage pipeline), opaque alpha-255 pixel redaction with forced `strip-all` metadata lock, pure-TS ICO encoding (`buildIcoFromPngBytes`), SVG XXE screening (`validateSvgSafety`), `MAX_CACHED_THUMBNAILS=96` (`> VIRTUAL_WINDOW=60`), and batch-flood toast suppression in `activity-manager.ts`. Harden `board.socket.ts` / `board.router.ts` / `board-client.ts` with server-issued HMAC `participantToken` credentials (`x-board-participant-token`) + salted IP kick markers and emit `X-N1-Deprecated-Auth: query-token` warnings (`SEC-08`). Replace arbitrary timing assumptions in `CronParserTool.tsx` (`data-hydrated` sync) and `useRenderActivity.ts` (`syncBounds` + passive scroll listeners).
- **Consequences:** All `53` routes compile at `103 kB` shared JS, `447/447` unit/integration tests (`phase08-sec10-board-kick.test.ts`, `phase08-image-studio.test.ts`), `10 × 12 MP` (`7,719 ms`), and `100 × 12 MP` (`27,213 ms`, `+0 MB` JS heap growth, `0` console/page errors, `0` uploads) pass cleanly (`PHASE_08_REPORT.md`).
