# N1 2.0 Master Roadmap — 20 Development Phases & 22 Selected Features

> **Status Discipline:** **Phase 00**, **Phase 01**, **Phase 02**, and **Phase 03** are complete on branch `n1-v2`. Phases **04–19** and later N1 2.0 feature scopes below remain *planned architecture specifications*—none are advertised as shipped in production (`main`).

---

## 1. The 22 Selected N1 2.0 Features

| ID | Feature Name | Pillar / Layer | Target Phases | Core Value & Architecture |
|---|---|---|---|---|
| **F01** | **Phase 00 Baseline Hardening, Bug Triage & CI Integrity** | Core Platform | Phase 01 | Fix blocking ESLint errors (`drop.service.ts`, `board-canvas.test.ts`), P0 security flaws, monorepo `.env` Next proxy config, and flaky tests. |
| **F02** | **Adaptive 3D & Motion Engine (5-Tier Quality Controller)** | Motion / WebGL | Phase 03, 04 | Shared GPU/CPU-aware runtime with `Ultra`, `High`, `Balanced`, `Low`, `Reduced Motion` tiers, visibility pause, Worker yielding, & automatic disposal. |
| **F03** | **Local Self-Hosted Typography (`Inter`, `Satoshi`/`Space Grotesk`, `JetBrains Mono`)** | Design System | Phase 02 | Bundle WOFF2 font assets via `next/font` / CSS `@font-face` (`font-display: swap`), eliminating silent system-font fallbacks. |
| **F04** | **Unified Dual-Theme Token Architecture (Dark + True Light Parity)** | Design System | Phase 02 | Replace all hardcoded `bg-black`/`text-white` leaks across Board, Duel, and Tools with semantic CSS variables passing WCAG AA contrast. |
| **F05** | **Responsive Adaptive App Shell & Accessibility Engine (320–3840px)** | Core UX / A11y | Phase 02 | Eliminate nested `<main>` landmarks, enforce `>= 44px` mobile touch targets, focus traps, keyboard shortcuts, and ultrawide layout rails. |
| **F06** | **Bespoke 3D Spatial Portal & Interactive Hero Canvas** | Portal (`/`) | Phase 04 | Lightweight WebGL spatial sculpture & telemetry visualization on `/` with seamless SVG/CSS static fallback on Low/Reduced Motion tiers. |
| **F07** | **Non-Blocking System Notifications & Accessible Dialogs** | Core UI | Phase 02 | Replace every `window.alert`/`confirm` across Board, Export, and Duel with accessible async confirmation dialogs & toast streams. |
| **F08** | **Zero-Trust Drop Hardening & Streaming Client Encryption Preview** | Drop (`/drop`, `/d/[code]`) | Phase 05, 06 | Close Multer 500MB vs 200MB pre-check gap, burn multi-file storage atomically, upgrade password hashing/salts, and show optional client-side encryption status. |
| **F09** | **Drop Envelope Inspection & Rich Recipient Media Sandbox** | Drop (`/drop`, `/d/[code]`) | Phase 06 | Safe sandboxed previews for images, code/markdown, JSON, and audio/PDF metadata alongside streaming ZIP downloads and urgency timelines. |
| **F10** | **Study Board Studio 2.0 (Demand-Driven Canvas & Touch-First Toolbar)** | Board (`/board/[code]`) | Phase 07 | Replace always-on 60fps rAF spin with dirty-flag rendering, fix `BoardHeader` overflow <= 768px, fix `ELEMENT_CHANGE` persistence & vector SVG stroke export. |
| **F11** | **Authoritative Study Board Moderation & Room Lifecycle** | Board (`/api/board`, `/ws/board`) | Phase 07, 08 | Add `CLAIM_HOST` to Zod schema, gate `STOP_PRESENTING`/`VIEWPORT_SYNC`/`PUT elements` by server token, prevent kick bypass, and close expired sockets cleanly. |
| **F12** | **Study Board Template Engine & Spatial Mini-Map** | Board (`/board`) | Phase 08 | Interactive zoom mini-map, touch pinch/pan refinement, high-DPI crisp export, and updated accurate 32-tool system templates. |
| **F13** | **Quably Duel 2.0 Security & Match Integrity Engine** | Duel (`/duel`, `/ws/duel`) | Phase 09 | Stop leaking secret `hostToken`/`playerToken` in REST/WS payloads, enforce token authentication on reconnect, fix difficulty matching & forfeit winner logic. |
| **F14** | **Dynamic Duel Arena FX & Expanded Technical Question Bank** | Duel (`/duel`) | Phase 09, 10 | Wire `calculateDuelReward` streak multipliers, clean up finished `activeRooms` memory leaks, expand question categories cleanly without duplicate padding, add adaptive theme surfaces. |
| **F15** | **N1 Tools Command Workbench & Client-Side Web Worker Scheduler** | Tools (`/tools`) | Phase 11 | Unified studio chrome with split-pane workspace, persistent presets, memory/worker status strip, and safe non-blocking execution for heavy tools. |
| **F16** | **Security & Correctness Overhaul of Core Utilities** | Tools (`/tools/*`) | Phase 11, 12 | Fix XSS in `MarkdownFormatterTool` (`DOMPurify`/strict sanitizer), fix `RegexTesterTool` zero-length infinite hang, implement real `CronParserTool` next-run solver, fix `JpgToPdfTool` natural dimensions, revoke blob URLs. |
| **F17** | **Universal Batch Image Converter v2 (Worker Compare, RAW/ZIP Drop, Presets)** | Tools (`/tools/image-converter`) | Phase 12, 13 | Move `BeforeAfterModal` decoding to worker pool, support direct `.zip` archive ingestion (`AAE_Files.zip`), improve Apple `IMG_O####.AAE` matching, and stabilize cold WASM test timing. |
| **F18** | **Client-Side Visual & Document Micro-Studios (SVG/PDF/Color Lab)** | Tools (`/tools/*`) | Phase 13, 14 | Interactive PDF merge/split/page-reorder preview, WCAG contrast checker & OKLCH/HSL Color Lab, high-DPI SVG rasterizer. |
| **F19** | **Multi-Step Local Pipeline Workflow Engine (`Drop` ↔ `Tools` ↔ `Board`)** | Cross-Pillar | Phase 15 | Chain client-side tool outputs (e.g., batch-converted/compressed images or SVG diagrams) directly into an ephemeral Drop or Study Board canvas without re-uploading twice. |
| **F20** | **Privacy-Preserving Telemetry & Hardened Admin Command Center** | Admin (`/admin`) | Phase 16 | Protect `/health/metrics` under admin auth, fix `CORS` `PATCH` + custom headers, fix `$regex` ReDoS in `listDrops`, add live expiration worker status & paginated queries. |
| **F21** | **Infrastructure Portability (`S3/R2` Storage Driver & Proxy Trust)** | Backend Infra | Phase 17 | Implement the declared `s3` (`Cloudflare R2`/`Backblaze B2`) streaming storage driver alongside `local`, add configurable `trust proxy`, and fail fast on default secrets in production. |
| **F22** | **Automated Quality, Responsive Visual Diff & Release Verification Gate** | QA & Release | Phase 18, 19 | Enforce `320px–3840px` Playwright layout/touch/contrast CI assertions, fix all 16 baseline E2E failures, complete `S3`/WS cleanup tests, and ship verified N1 2.0 release. |

---

## 2. The 20 Development Phases (Phases 00–19)

| Phase | Title | Primary Deliverables | Linked Features | Status |
|---|---|---|---|---|
| **Phase 00** | Repository Audit, Safety, Architecture & GitHub Baseline | Dedicated `n1-v2` branch, baseline tests/build, 16-viewport screenshot census, complete architecture & security docs, ROADMAP | — | **COMPLETE** |
| **Phase 01** | Baseline Critical Defect & P0 Security Remediation | Fix root ESLint errors, monorepo `.env` loading, Duel token leak & WS hijack, Markdown XSS, Regex hang, `magic-bytes` `<4B` gap, `env.ts` prod fail-fast, Board responsive/sync, Cron/PDF/URL leaks | F01, F13, F16, F20 | **COMPLETE** |
| **Phase 02** | Unified Design System, Fonts, Theme Parity & Responsive Shell | Bundled SIL OFL 1.1 variable WOFF2 fonts (`87.9 KB`), original SVG brand & motifs, Obsidian Dark / Mineral Paper Light semantic tokens, `27` shared UI primitives, motion tokens, & full screen migration | F03, F04, F05, F07 | **COMPLETE** |
| **Phase 03** | Adaptive 3D & Motion Engine Architecture | Lazy-loaded `three 0.187.0` + `@react-three/fiber 9.8.2` `N1 Spatial Core`, `motion 15.0.2` transitions, `GraphicsProvider` 5-tier controller with hysteresis & Worker yielding, custom GLSL shader ring, offscreen/hidden pause, SVG fallback & `GraphicsSettingsControl` | F02 | **COMPLETE** |
| **Phase 04** | Portal (`/`) 3D Spatial Experience & Information Architecture | Redesign `/` with custom spatial hero scene, non-generic typographic hierarchy, accurate copy (`bcryptjs` honesty), instant Drop launcher | F02, F06 | Planned |
| **Phase 05** | Ephemeral Drop Backend Integrity & Storage Hardening | Multer aggregate 200MB stream/size abort guard, atomic multi-file burn cleanup, staging `tmp/` sweep, CORS `PATCH`/headers fix, auth on `/metrics` | F08, F20 | Planned |
| **Phase 06** | Ephemeral Drop Frontend UX & Sandboxed Media Viewer | Redesign `/drop`, `/drop/success/[code]`, `/d/[code]`, accessible password/view inputs, preview sandbox, `RecentDropsDrawer` keyboard accessibility | F08, F09 | Planned |
| **Phase 07** | Study Board Responsive Layout & Canvas Render Engine | Fix `BoardHeader` overflow (`<= 768px`), fix `BoardToolbar` wrap, replace idle 60fps rAF loop with dirty rendering, persist `ELEMENT_CHANGE`, SVG stroke export | F10 | Planned |
| **Phase 08** | Study Board Authoritative Host Controls & Room Security | Add `CLAIM_HOST` to Zod schema, gate `STOP_PRESENTING`/`VIEWPORT_SYNC`/REST mutations by role/token, fix `roomKickedUsers` leak, close WS on DB expiry, spatial mini-map | F11, F12 | Planned |
| **Phase 09** | Quably Duel 2.0 Protocol, Theme & Fairness Engine | Implement difficulty-aware matchmaking, `calculateDuelReward` streak scoring, forfeit vs score consistency, full Light/Dark Arena styling, `activeRooms` cleanup | F13, F14 | Planned |
| **Phase 10** | Quably Duel Expanded Question Bank & Replay Studio | Expand categories beyond 5–6 questions, eliminate synthetic `-dup` padding, replayable round breakdown accordion with native `<button>` semantics | F14 | Planned |
| **Phase 11** | Developer & Text Toolbox Split-Pane Workbench & Security Fixes | Fix `CronParserTool` solver, `RegexTesterTool` worker isolation, `MarkdownFormatterTool` strict sanitization, `320px` toolbar wrapping (`/tools/json-formatter`) | F15, F16 | Planned |
| **Phase 12** | Media & PDF Studio Hardening (PDF XObject, Exif, Blob Cleanup) | Fix `JpgToPdfTool` natural dimensions, revoke leaked object URLs, guard TIFF/EXIF offset loops, integrate shared Worker runner | F16 | Planned |
| **Phase 13** | Universal Batch Image Converter v2 | Worker-offloaded `BeforeAfterModal`, direct `.zip` batch extraction in browser, `IMG_O####.AAE` matching improvement, stabilized HEIC WASM tests | F17 | Planned |
| **Phase 14** | Expanded Client-Side Visual & Document Micro-Studios | Upgraded SVG rasterizer, OKLCH/WCAG Color Lab, multi-page visual PDF inspector & page organizer (all 100% browser-local) | F18 | Planned |
| **Phase 15** | Cross-Pillar Local Workflow Engine (`Tools` ↔ `Drop` ↔ `Board`) | "Send to Ephemeral Drop" and "Insert onto Study Board" local handoff actions preserving zero intermediate telemetry | F19 | Planned |
| **Phase 16** | Admin Command Center & Telemetry Hardening | Fix `admin/login` spurious unauthenticated `401` probe, ReDoS protection in `listDrops`, live worker heartbeat check, `/design-system` 320px tab fix | F20 | Planned |
| **Phase 17** | S3/Cloudflare R2 Storage Driver & Multi-Instance Readiness | Complete `S3StorageService` implementation matching `STORAGE_DRIVER=s3`, `EXDEV` cross-device fallback, proxy trust configuration | F21 | Planned |
| **Phase 18** | Full-Stack E2E Repair, Accessibility & Ultrawide QA Sweep | Fix all stale E2E tests (`board-multiplayer` `"Host"`, rate-limit isolation, responsive selectors), verify keyboard/screen-reader & 320–3840px across dark/light | F22 | Planned |
| **Phase 19** | Release Hardening, Performance Audit & Production Promotion | Zero-error lint/typecheck/unit/integration/E2E/build gate, bundle budget verification, changelog & release tag from `n1-v2` to `main` (on user approval) | F22 | Planned |
