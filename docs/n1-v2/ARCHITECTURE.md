# N1 System Architecture (File-Verified — Updated Through Phase 10)

> Verified directly against source files on branch `n1-v2` (post-Phase 10 **N1 Developer Studio**, Phase 09 **N1 PDF Studio**, Phase 08 **N1 Image Studio** & `SEC-10`, **N1 Lens**, **N1 Clipboard**, **N1 Activity**, typed **Handoffs**, and full `32`-tool `useWorkspaceScopedState`). See [DEVELOPER_STUDIO.md](./DEVELOPER_STUDIO.md), [PDF_STUDIO.md](./PDF_STUDIO.md), [IMAGE_STUDIO.md](./IMAGE_STUDIO.md), [PHASE_08_REPORT.md](./PHASE_08_REPORT.md), [PHASE_09_REPORT.md](./PHASE_09_REPORT.md), and [PHASE_10_REPORT.md](./PHASE_10_REPORT.md).

---

## 1. High-Level Topology & Workspace Dependencies

```mermaid
flowchart LR
  User["Browser (Next.js 15.5 / React 19 / Workers)"] -->|HTTPS SSR/SSG & Static| Vercel["Vercel Hosting (@n1/web)"]
  User -->|REST JSON & Multipart XHR| RenderAPI["Render Node.js (@n1/api - Express 4.22.3)"]
  User -->|WSS /ws/board & /ws/duel| RenderAPI
  User -.->|100% Local Web Workers / OPFS / Canvas| LocalTools["32 Browser Tools (Zero Upload)"]
  RenderAPI -->|Mongoose 9.10.2| Mongo["MongoDB (n1_drop)"]
  RenderAPI -->|Local fs streams| Disk["storage/drops/YYYY-MM"]
```

```mermaid
graph TD
  Config["@n1/config (theme.ts, server.ts)"] --> Shared["@n1/shared (constants, types, business-logic)"]
  Shared --> Validation["@n1/validation (Zod 3.25 schemas)"]
  Config --> Api["@n1/api (Express + ws + Mongoose)"]
  Shared --> Api
  Validation --> Api
  Config --> Web["@n1/web (Next.js App Router)"]
  Shared --> Web
  Validation --> Web
```

---

## 2. Package & Dependency Census (`pnpm ls --depth 0 -r`)

| Package | Runtime Dependencies | Key Versions |
|---|---|---|
| Root (`n1-monorepo`) | Dev tooling only | `typescript 5.9.3`, `eslint 8.57.1`, `prettier 3.9.9`, `@playwright/test 1.63.0`, `pnpm 10.13.1` |
| `@n1/shared` | None (pure TS) | Types (`Drop`, `Board`, `Duel`, `Admin`), `13` allowed extensions, `9` board templates, `10` duel categories, `calculateDuelReward` |
| `@n1/config` | `@n1/shared` | `SERVER_DEFAULTS`, `N1_PRIMITIVES`, `N1_SEMANTIC_TOKENS`, `N1_DESIGN_SCALE`, `THEME_COLORS` |
| `@n1/validation` | `@n1/shared`, `zod 3.25.76` | Zod request & WebSocket message schemas; `vitest 3.2.7` |
| `@n1/api` | `@n1/{config,shared,validation}`, `express 4.22.3`, `ws 8.22.0`, `mongoose 9.10.2`, `multer 2.4.0`, `archiver 8.0.0`, `bcryptjs 3.0.3`, `helmet 8.3.0`, `cors 2.8.6`, `express-rate-limit 8.7.0`, `dotenv 16.6.1` | `tsx 4.23.15`, `supertest 7.3.0`, `vitest 3.2.7` |
| `@n1/web` | `@n1/{config,shared,validation}`, `next 15.5.26`, `react 19.3.0`, `react-dom 19.3.0`, `three 0.187.0` *(lazy)*, `@react-three/fiber 9.8.2` *(lazy)*, `motion 15.0.2` *(async LazyMotion)*, `heic-to 1.6.7`, `fflate 0.8.4`, `exifr 7.1.3`, `utif2 4.1.0`, `pdf-lib 1.17.1`, `pdfjs-dist 4.10.38` *(lazy + self-hosted worker)*, `js-yaml 5.6.0`, `smol-toml 1.9.1`, `sql.js 1.17.0` *(lazy self-hosted WASM worker)*, `mermaid 12.4.1` *(lazy)*, `diff 9.0.0`, `marked 18.4.1`, `dompurify 3.5.1`, `cron-parser 5.10.7`, `cronstrue 3.66.0`, `qrcode 1.5.4` | `tailwindcss 3.4.19`, `@types/three 0.187.0`, `vitest 5.0.2`. |

---

## 3. Frontend Route & Component Inventory (`apps/web/src/app/`)

| Route | Render Type (`next build`) | First Load JS | Purpose & Primary Modules |
|---|---|---|---|
| `/` | Static (`○`) | `174 kB` | Portal home, lazy-loaded 3D `N1SpatialCore` + instant `PortalSpatialAperture` SVG fallback, Drop code form, unified `PortalQuickStudioDock` (`Ctrl+K` / `/workspace` / `/dashboard`) |
| `/studio/image` | Static (`○`) | `105 kB` | **N1 Image Studio** lazy workbench (`ImageStudioWorkbench`, 10 contextual inspectors, non-destructive `EditRecipe`, permanent pixel redaction, target-KB compression, SVG XXE guard, pure-TS ICO/BMP, SHA-256/dHash/palette, collage, sanitized ZIP export) |
| `/studio/pdf` | Static (`○`) | `107 kB` | **N1 PDF Studio** lazy workbench (`PdfStudioWorkbench`, lazy `pdfjs-dist` local worker `/workers/pdf.worker.min.mjs` + `pdf-lib`, merge/split/rotate/blank organize, split ZIP, image/PDF conversion, embedded text extraction with non-OCR disclosure, lossless/raster compress, annotations & visual signatures, metadata scrub) |
| `/studio/developer` | Static (`○`) | `107 kB` | **N1 Developer Studio** lazy workbench (`DeveloperStudioWorkbench`, Data Studio JSON/YAML/TOML/XML/CSV/TS + Blob worker, isolated `allow-scripts` Code Sandbox, browser API Client, self-hosted Worker SQLite WASM, Regex/Cron/JWT/Crypto/`.env`/Logs, sanitized Mermaid + Gradients/Colors/Git ref) |
| `/inspect` | Static (`○`) | `183 kB` | **N1 Lens** Universal Local File Inspector (`InspectionWorkbench`, magic-byte detector, EXIF/PDF/ZIP/TAR/AAE parsers, `file-hash.worker.ts` 1 MB SHA-256/512, safe previews, CWE-1236 export) |
| `/workspace` | Static (`○`) | `143 kB` | Multi-tool tabbed & split-pane workspace (`WorkspaceShell`, `N1WorkspaceStore`, `32/32` `useWorkspaceScopedState`, detachable tab jobs, typed handoff receiver) |
| `/dashboard` | Static (`○`) | `188 kB` | Customizable personal dashboard (`DashboardShell`, `7` widgets + Lens/Clipboard/Activity shortcuts, `n1_tool_collections_v1` CRUD) |
| `/drop` | Static (`○`) | `144 kB` | File/Text upload UI (`XMLHttpRequest` progress, `DropTransferVisual` conduit, expiry presets, password, burn/view limits) |
| `/drop/success/[code]` | Dynamic (`ƒ`) | `151 kB` | Share URL, 6-char code, QR (`qrcode`), cryptographic owner deletion trigger, `ShareSheet` |
| `/d/[code]` | Dynamic (`ƒ`) | `148 kB` | Recipient unlock (`x-unlock-token`), text/inline viewer, single download, streaming ZIP |
| `/board` | Static (`○`) | `122 kB` | Study Board lobby & 9 preset template starter selector |
| `/board/[code]` | Dynamic (`ƒ`) | `162 kB` | Collaborative HTML5 Canvas (`BoardCanvas` Dark/Light adaptive grid), `BoardHeader`, `BoardToolbar`, `BoardChatDrawer`, `ParticipantsModal`, `ShareModal` |
| `/duel` | Static (`○`) | `119 kB` | Quably Duel category/difficulty setup, live matchmaking queue, private code join |
| `/duel/[code]` | Dynamic (`ƒ`) | `153 kB` | 1v1 real-time battle (`DuelLobby`, `DuelArena` authoritative Motion reveals, `DuelResults`) over `/ws/duel` |
| `/tools` | Static (`○`) | `124 kB` | Searchable directory of **32** client-side utilities (`TOOLS`), unified `useActivityPreferences()` favorites & recents |
| `/tools/[slug]` | SSG (`●` × 32) | `138 kB` | Per-tool code-split dynamic runners (`ToolRunner.tsx` + `ToolChunkErrorBoundary` retry + `registry.ts`; `ImageConverterTool` runs via `processingEngine` + `workload-coordinator`) |
| `/admin/login` & `/admin` | Static (`○`) | `169 / 173 kB` | `sessionStorage` bearer token login, drop moderation, abuse queue, IP-hash blocklist, telemetry, audit logs |
| `/design-system`, `/help`, `/privacy`, `/terms` | Static (`○`) | `136–165 kB` | Interactive design-system & spatial quality gallery (`/design-system` `165 kB`), docs/FAQ, privacy, terms (`136 kB`) |
| `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml` | Static (`○`) | `103 kB` | PWA & crawler metadata (excludes ephemeral `/d/*`, `/board/*`, `/duel/*`, `/admin/*`) |

---

## 4. Client-Side Toolbox Census (`32` Verified Tools in `apps/web/src/lib/tools-data.ts`)

Note: Documentation previously claimed `31` tools (including a stale `"31 Client Tools"` label in `packages/shared/src/constants/board-templates.ts:703`); the actual codebase contains **`32`** tools across 4 categories:
- **Developer Tools (`11`):** `json-formatter`, `base64`, `url-encoder`, `jwt-debugger`, `uuid-generator`, `hash-generator`, `qr-code-generator`, `regex-tester`, `html-entity`, `timestamp-converter`, `cron-expression`.
- **Text Utilities (`8`):** `word-counter`, `text-case-converter`, `diff-checker`, `markdown-formatter`, `lorem-ipsum`, `slug-generator`, `line-sorter`, `string-escaper`.
- **Calculators (`5`):** `percentage-calculator`, `unit-converter`, `gst-calculator`, `aspect-ratio`, `age-calculator`.
- **Image & PDF (`8`):** `image-converter` *(Universal Batch HEIC/AAE/WebP/BMP/AVIF Worker Studio)*, `image-compressor`, `image-resizer`, `jpg-to-png`, `svg-to-png`, `jpg-to-pdf`, `color-converter`, `image-metadata`.

### Universal Batch Image Converter Engine (`apps/web/src/lib/image-converter/`)
17 modular TS files implementing:
- Magic-byte binary detection (`format-detector.ts`), decompression bombs limits (`validation.ts`), capability probe (`capabilities.ts`).
- Apple AAE XML & `bplist00` parsing (`aae-parser.ts`), directory-prioritized case-insensitive matcher (`aae-matcher.ts`), opt-in experimental renderer (`aae-renderer.ts`).
- Web Worker pool (`worker-pool.ts`, `image-converter.worker.ts`) offloading transforms while delegating HEIC decode via `REQUEST_HEIC_BITMAP` RPC to a single lazy main-thread `heic-to/csp` instance (`decoder.ts`), `utif2` TIFF decoding, 24/32-bit `bmp-encoder.ts`, TIFF EXIF normalization & GPS wipe (`metadata.ts`).
- Session OPFS disk cache fallback (`memory-manager.ts`), virtualized Queue UI (`QueueList.tsx`), and streaming/split `fflate.Zip` + `showDirectoryPicker` export (`download-manager.ts`).

---

## 5. Backend REST API, Database & WebSocket Infrastructure (`apps/api`)

### REST API Mounts (`/api` and `/api/v1`)
- **Health (`health.router.ts`):** `GET /health` *(public liveness)*, `GET /metrics` / `GET /api/health/metrics` *(protected by `requireAdminAuth`)*.
- **Drop (`drop.router.ts`):** `POST /drop` *(early `200MB` cumulative upload size abort guard + atomic multi-file burn cleanup on response finish)*, `GET /drop/:code`, `GET /drop/:code/meta`, `POST /drop/:code/unlock`, `GET /drop/:code/download/:fileId`, `GET /drop/:code/download-zip` (`/download-all`), `DELETE /drop/:code`, `POST /drop/:code/report`.
- **Board (`board.router.ts`):** `POST /board/rooms`, `GET /board/rooms/:code`, `POST /board/rooms/:code/claim-host`, `PUT /board/rooms/:code/elements`, `POST /board/rooms/:code/clear`.
- **Duel (`duel.router.ts`):** `POST /duel/rooms`, `GET /duel/rooms/:code`, `POST /duel/rooms/:code/join`.
- **Admin (`admin.router.ts`):** `POST /admin/auth/login`, `GET /admin/auth/me`, `POST /admin/auth/logout`, `GET|DELETE /admin/drops*`, `GET|PATCH /admin/reports*`, `GET|POST|DELETE /admin/blocked-sources*`, `GET /admin/system/{health,storage,stats}`, `GET /admin/audit-logs`.

### MongoDB Models (`apps/api/src/models/`)
7 Mongoose collections: `Drop`, `DropFile`, `BoardRoomModel`, `DuelRoom`, `AbuseReport`, `AuditLog`, `BlockedSource`. Background `ExpirationService` runs every `CLEANUP_INTERVAL_SECONDS` (`60s` default) to purge expired local files and DB documents.

### WebSocket Servers (`apps/api/src/websocket/`)
- **`/ws/board` (`board.socket.ts`):** Single-process in-memory room registry + debounced Mongo persistence on `ELEMENTS_UPDATE` and `ELEMENT_CHANGE`. Supports all `20` Zod-validated client messages (including `CLAIM_HOST`) and `22` server events, with server role verification on `STOP_PRESENTING`/`VIEWPORT_SYNC` and REST-to-WS broadcast synchronization. Event-driven dirty-flag `BoardCanvas` rendering + vector freehand stroke SVG export (`board-export.ts`).
- **`/ws/duel` (`duel.socket.ts`):** Single-process in-memory `activeRooms` (with automatic post-match TTL/settlement cleanup) + category matchmaking queues (`53` banked questions in `duel-question-bank.ts`). Public `hostId`/`opponentId` separated cleanly from secret bearer tokens, with single-settlement finality guards and serialized `SUBMIT_ANSWER` processing.

---

## 6. Deployment & State Management Summary

- **Adaptive Application Shell & Responsive Layer (`apps/web/src/components/shell/`, `SiteShell.tsx`, `Navbar.tsx`):** Context-aware 6-mode `ShellProvider` (`portal`, `workspace`, `tool-workspace`, `board-fullscreen`, `duel-focused`, `admin`), collapsible `AppSidebar` (`n1-sidebar-collapsed` persistence + compact `1024px` laptop rail), safe-area-aware `MobileBottomNav` (keyboard/landscape auto-hide), `WorkspaceContainer`/`AdaptiveSplitPane`/`CollapsiblePanel` primitives, bidirectional `PortalQuickStudioDock`, Tools Grid/List persistence, and semantic Light/Dark `/admin` parity (`APP_SHELL.md`, `RESPONSIVE_ARCHITECTURE.md`).
- **Spatial, Graphics Quality & Motion Layer (`apps/web/src/components/{spatial,motion}/`, `apps/web/src/lib/graphics/`):** 5-tier adaptive controller (`GraphicsProvider`, `useGraphicsQuality`, `useRenderActivity`) with hysteresis & Worker yielding (`workload-coordinator.ts` wired to `ImageConverterTool`), lazy-loaded `N1SpatialCore` / `SpatialCoreCanvas` with `SceneErrorBoundary`, `webglcontextlost` recovery & `SceneResourceRegistry` disposal, `ThemeAwareLighting`, portable GLSL shader ring (`shaders.ts`), `MotionProvider` (`LazyMotion` async `domAnimation` + `MotionConfig reducedMotion="user"`), `PageTransition`, and `GraphicsSettingsControl`.
- **Shared Processing & Worker Orchestration (`apps/web/src/lib/processing/`, `apps/web/src/lib/tools/registry.ts`, `ProcessingDiagnosticsPanel.tsx`):** Centralized `N1ProcessingEngine` (with `getOwnerJobState`, `pauseJob`/`resumeJob` guarded by `supportsPause`, `retryJob`, `detachOwnerJobs`, `attachOutputAssets`), `ProcessingJobStore` (`attemptId` guards), `AdaptiveJobScheduler` (Low-Memory Mode `concurrency = 1`), `SharedWorkerPool`, `SharedAssetStore` (refcounted OPFS + IndexedDB + RAM fallback), `resourceLifecycle`, capability detector, `workload-coordinator`, typed `32`-tool / `36`-operation registry, and `/design-system` Tab 5 diagnostics panel ([PROCESSING_ENGINE.md](./PROCESSING_ENGINE.md), [WORKER_ARCHITECTURE.md](./WORKER_ARCHITECTURE.md)).
- **Inter-Service Architecture — N1 Lens, Smart Clipboard, Activity & Handoffs (`apps/web/src/lib/{inspection,clipboard,activity,handoff}/`, `apps/web/src/components/{inspection,clipboard,activity}/`):** Client-only `lensStore` (`/inspect`), session-RAM `clipboardStore` (`25` items / `120 MB`, sensitivity flagging/masking, zero `localStorage` persistence), global `GlobalServicesShell` (`ClipboardDrawer` + `ActivityDrawer`), and `handoffStore` zero-copy routing across all `32` `useWorkspaceScopedState`-backed tools ([FILE_INSPECTOR.md](./FILE_INSPECTOR.md), [SMART_CLIPBOARD.md](./SMART_CLIPBOARD.md), [TASK_MANAGER.md](./TASK_MANAGER.md), [ASSET_HANDOFFS.md](./ASSET_HANDOFFS.md)).
- **Command Center, Multi-Tool Workspace & Personal Preferences (`apps/web/src/lib/{commands,workspace,preferences}/`, `apps/web/src/components/{command-center,workspace,dashboard}/`):** Typed `N1CommandRegistry` + lazy `CommandCenterDialog` (`Ctrl+K`/`Cmd+K`, fuzzy/alias scoring, auth checks, inline destructive confirmations), session-scoped `N1WorkspaceStore` (`maxTabs: 12`, `maxHeavyTabs: 3`, `maxWarmLightweightMounts: 6`, `WorkspaceInstanceProvider`, `useWorkspaceScopedState`), and versioned `localStorage` stores (`n1_dashboard_config_v1`, `n1_tool_collections_v1`, unified `useActivityPreferences()`) ([COMMAND_REGISTRY.md](./COMMAND_REGISTRY.md), [WORKSPACE_ARCHITECTURE.md](./WORKSPACE_ARCHITECTURE.md), [DASHBOARD_CUSTOMIZATION.md](./DASHBOARD_CUSTOMIZATION.md)).
- **Deployment Blueprints:**
  - `vercel.json`: runs `pnpm build:web` -> `apps/web/.next`. Production `main` serves `https://n1-pi-eight.vercel.app`; development branch `n1-v2` builds isolated preview deployments without altering production.
  - `render.yaml`: free-tier Node service running `pnpm install && pnpm build:api` -> `pnpm start:api` (`PORT=10000`, `STORAGE_DRIVER=local`). Note: Render uses ephemeral container disk—restarts wipe `./storage/drops` until `S3StorageService` is implemented.
