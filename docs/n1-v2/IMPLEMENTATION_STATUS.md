# N1 2.0 Implementation Status & Defect Tracker

> **Current Phase:** Phase 01 — Comprehensive Stability, Security and Functional Remediation (`COMPLETE` on `n1-v2`).  
> **Production Baseline (`main` @ `d559746`):** Live N1 v1.1 untouched (`Drop`, `Board`, `Duel`, `Admin`, `32 Tools`). Next scheduled work: **Phase 02** (Design System, Self-Hosted Fonts & Dual-Theme Parity).

---

## 1. Module Implementation Census (Post-Phase 01)

| Pillar / Module | Current State (`n1-v2`) | Phase 01 Remediations & Remaining Planned Work |
|---|---|---|
| **Ephemeral Drop (`/drop`, `/d/[code]`)** | **Hardened (Phase 01 Complete)** | Early `200MB` upload cap, multi-file burn-after-reading cleanup before stream close, `EXDEV` move fallback, `tmp/` sweep, `<4B` `.txt` signature/control-byte fix, honest copy. *Phase 05–06/17:* query-token header-only migration, `S3StorageService`. |
| **Study Board (`/board`, `/board/[code]`)** | **Hardened & Mobile-Fixed (Phase 01 Complete)** | Always-visible `Share` (`320px–3840px`), stacked tablet zoom dock, `"View Only"` tag fix, non-blocking dialogs, `CLAIM_HOST` Zod support, REST/WS auth & `ELEMENT_CHANGE` persistence, dirty-render `BoardCanvas`, SVG stroke/highlighter export. *Phase 02/07–08:* Light/Dark semantic tokens, `SEC-10` server kick tokens, mini-map. |
| **Quably Duel (`/duel`, `/duel/[code]`)** | **Hardened (Phase 01 Complete)** | `SEC-01` token separation & hijack blocks, single-settlement match finality guard, serialized `SUBMIT_ANSWER`, `activeRooms` cleanup, accessible accordions. *Phase 02/09–10:* Light/Dark theme parity, difficulty matching, expanded question bank. |
| **Developer Toolbox (`32` tools)** | **Hardened (Phase 01 Complete)** | `DOMPurify`+`marked` XSS defense, Worker `regex-runner`, `cron-parser`+`cronstrue` schedules with TZ/DST, `pdf-lib` real XObject dimensions, object URL cleanup, SSR hydration fixes (`Timestamp`, `Age`, `Cron`), `320px` toolbar wrapping. *Phase 02/11–14:* Split-pane workbench, Light theme input text contrast polish. |
| **Universal Image Converter (`/tools/image-converter`)** | **Hardened (Phase 01 Complete)** | `BeforeAfterModal` offloaded to disposable Worker pool, `QueueList` effect dependency fix, stabilized 15s cold-WASM Vitest timeout, `<=320px` responsive layout passing. *Phase 13:* `.zip` ingestion & `IMG_O####.AAE` matching enhancements. |
| **Admin Console (`/admin`, `/admin/login`)** | **Hardened (Phase 01 Complete)** | Eliminated unauthenticated `401` probe on `/admin/login`, `requireAdminAuth` on `/health/metrics`, CORS `PATCH` + custom headers, `$regex` ReDoS escape, `ObjectId` guard, `totalBytesStored` sync. *Phase 16:* Token revocation store, paginated tables. |
| **N1 2.0 Adaptive 3D, Fonts & Dual-Theme UI** | **Scheduled Next (Phase 02–04)** | Single `<main>` landmarks, `>=40px/44px` Navbar targets, `FirstUseGuide`/`Tabs` mobile overlap fixes, and `prefers-reduced-motion` already live; self-hosted `Inter`/`Satoshi`/`JetBrains Mono` fonts and Light/Dark token parity across Board/Duel/Tools start in **Phase 02**. |

---

## 2. Phase 01 Defect Resolution Tracker

| Baseline Finding | Status | Verified Resolution |
|---|---|---|
| `SEC-01` Duel token exposure & hijack | **Resolved** | `duel-room.service.ts`, `duel.socket.ts`, `duel-client.ts`, `phase01-security.test.ts` |
| `SEC-02` Markdown XSS | **Resolved** | `markdown-safe.ts`, `TextTools.tsx`, `phase01-tools-security.test.ts`, E2E test |
| `SEC-03` Board REST/WS authorization & sync | **Resolved** | `board.router.ts`, `board.socket.ts`, `board.schema.ts`, `phase01-security.test.ts` |
| `SEC-04` Production credential fallbacks | **Resolved** | `apps/api/src/config/env.ts` (`buildApiEnv()` fail-fast), `.env.example` |
| `SEC-05` Public `/metrics` telemetry | **Resolved** | `apps/api/src/routes/health.router.ts` (`requireAdminAuth`), `health.test.ts` |
| `SEC-06` Magic-byte `<4B` `.txt` bypass | **Resolved** | `apps/api/src/security/magic-bytes.ts`, `phase01-security.test.ts` |
| Monorepo `.env` routing (`Next.js` vs `API`) | **Resolved** | `apps/web/next.config.mjs`, `apps/web/src/lib/env.ts`, `next dev` & `next start` E2E verified |
| Root ESLint errors & parallel test timeout | **Resolved** | Fixed lint rules (`0` errors) + `package.json` `--workspace-concurrency=1` |
| `/admin/login` `401` probe, CORS `PATCH`, ReDoS, stats drift | **Resolved** | `admin/login/page.tsx`, `middleware.ts`, `admin.service.ts`, `admin.router.ts` |
| `BoardHeader` overflow, `Share` visibility, SVG strokes, idle rAF | **Resolved** | `BoardHeader.tsx`, `BoardToolbar.tsx`, `BoardCanvas.tsx`, `board-export.ts`, `board-multiplayer.spec.ts` |
| `RegexTester` hang, `CronParser` mock, `JpgToPdf` dims, URL leaks, SSR `#418` | **Resolved** | `regex-runner.ts`, `cron-helper.ts`, `pdf-builder.ts`, `ImagePdfTools.tsx`, `DeveloperTools.tsx`, `CalculatorTools.tsx` |
| Multi-file burn cleanup, early `200MB` cap, `tmp/` sweep | **Resolved** | `drop.router.ts`, `drop.service.ts`, `storage.service.ts`, `expiration.service.ts` |
| `SEC-09` (non-revocable JWTs), `SEC-10` (self-reported kick ID), Light-mode Board/Duel tokens | **Tracked** | Documented in `KNOWN_LIMITATIONS.md` / `SECURITY.md` for Phases 02, 08, 16 |
