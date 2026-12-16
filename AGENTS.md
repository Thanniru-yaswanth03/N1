# AGENTS.md — N1 2.0 Mandatory Engineering & Agent Instructions

This file preserves the permanent engineering, design, testing, documentation, and release rules for all human contributors and AI agent sessions working in **PROJECT_N1**.

## 1. Repository & Branch Safety Rules
- **Production branch (`main`):** Tracks live Vercel production (`https://n1-pi-eight.vercel.app`) and Render backend (`https://n1-api.onrender.com`). **NEVER** push unfinished phases directly to `main`.
- **Development branch (`n1-v2`):** Dedicated N1 2.0 development branch branched from baseline `d559746`. Commit and push phase work to `n1-v2` for Vercel Preview verification unless explicitly instructed to release.
- **Git hygiene:** Never force-push, rewrite shared history, or delete existing branches. Never commit `.env`, `.env.*` (except `.env.example`), tokens, credentials, `node_modules/`, `storage/`, `.next/`, `dist/`, `test-results/`, or `playwright-report/`.
- **Preserve user modifications:** Inspect `git status` and preserve unrelated local changes.

## 2. Premium Product & Visual Standard (N1 2.0)
- Build N1 to feel like precision creative/developer software (inspired by the craft of Apple, Linear, Raycast, Figma, Spline, and Vercel — never generic AI card grids).
- **Avoid:** Repetitive gradient-pill card grids, predictable violet-only themes, heavy gratuitous glassmorphism, oversized marketing typography, blocking `alert()`/`confirm()` dialogs, and decorative motion that slows core tools.
- **Adaptive 3D & Motion Engine Rules:**
  - Support quality tiers: `Ultra`, `High`, `Balanced`, `Low`, and `Reduced Motion`.
  - Respect `prefers-reduced-motion`, pause rendering when offscreen or `document.hidden === true`, dispose Three.js/WebGL resources cleanly, provide non-WebGL fallbacks, and never let visual effects starve Web Workers (`ImageConverterTool`, OCR, ZIP, canvas drawing).
- **Theme Parity:** Support cohesive **Dark** and **Light** modes across **all** routes (`Drop`, `Board`, `Duel`, `Tools`, `Admin`). Zero hardcoded `bg-black`/`text-white` leaks on themed containers.
- **Responsive Range:** Verify `320px` to `3840px` widths (portrait & landscape, touch targets >= 40–44px on mobile, safe-area insets, zero horizontal overflow or clipped buttons).

## 3. Functional Completeness & Truthfulness
- Every visible control must work end-to-end with real processing logic (zero mock outputs, zero fake progress bars, zero placeholder results).
- Handle corrupted files, unsupported browser codecs, WebGL fallback, offline/network errors, rate limits (`429`), storage pressure, and permissions gracefully.
- Preserve existing working features across **Drop**, **Study Board**, **Quably Duel**, **Tools (`32` client-side utilities)**, and **Admin**.
- Do not fabricate metrics, bundle measurements, frame rates, physical-device tests, or passing tests.

## 4. Architecture & Privacy Constraints
- **Zero-cost architecture:** Use free/open-source libraries compatible with MIT/Apache/LGPL-3.0 browser usage and free tiers (Vercel, Render, MongoDB Atlas M0). No paid third-party APIs or subscriptions.
- **Strict privacy:** Client-side tools (`/tools/*`, especially Image Converter) must process data 100% locally in browser Workers/Canvas/OPFS with zero external uploads.
- **No unnecessary dependencies:** Evaluate libraries carefully before adding; justify license, React 19 compatibility, and gzipped bundle impact in `docs/n1-v2/DECISIONS.md`.

## 5. Mandatory Phase Quality Gate
Before closing ANY phase:
1. Run `pnpm typecheck`.
2. Run root `pnpm lint` AND `pnpm --filter @n1/web lint`.
3. Run `pnpm test` (sequentially if needed + diagnose any CPU-contention timeouts) and new phase unit/integration tests.
4. Run `pnpm build`.
5. Run relevant Playwright E2E specs, inspect browser console/network errors, verify accessibility, and capture real responsive screenshots.
6. Update `README.md`, `CHANGELOG.md`, `docs/n1-v2/IMPLEMENTATION_STATUS.md`, `docs/n1-v2/ARCHITECTURE.md`, `docs/n1-v2/TEST_RESULTS.md`, and `docs/n1-v2/KNOWN_LIMITATIONS.md`.
7. Verify git diff (zero secrets), push to `n1-v2`, verify remote commit hash + preview deployment URL, and return the mandatory `ALL DONE` / `PHASE NOT COMPLETE` status gate. Do not auto-start the next phase.
