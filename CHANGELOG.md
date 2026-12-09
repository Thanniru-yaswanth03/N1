# Changelog

All notable changes to **N1** are documented in this file.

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
