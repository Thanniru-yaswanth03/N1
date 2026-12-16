# N1 2.0 — Release Candidate Checklist (`n1-v2`)

| Check Category | Gate Criterion | Status | Evidence |
|---|---|---|---|
| **Branch Protection** | `main` (`d559746`) untouched; RC staged exclusively on `n1-v2` | **PASS** | `git branch -vv`, live `https://n1-pi-eight.vercel.app` HTTP `200` |
| **Type Safety & Linting** | `pnpm typecheck`, root `pnpm lint`, `@n1/web lint` zero errors | **PASS** | Clean after final code edit (`0` errors) |
| **Monorepo Test Suite** | All unit & integration suites pass (`@n1/validation`, `@n1/api`, `@n1/web`) | **PASS** | `45` files, `505 / 505` passed (incl. persistent `SEC-09` MongoDB TTL check) |
| **Production Build** | Clean `pnpm build` across all packages + Next.js static/dynamic routes | **PASS** | `60 / 60` routes, Next.js `15.5.31`, `106 kB` shared First Load JS |
| **Full Playwright E2E Suite** | Complete 34-spec Playwright suite on final source & test state | **PASS** | `129 / 129` passed (`4.8m`, `0` failed, `0` skipped, `0` retries) incl. Flow OCR & Media |
| **Cross-Browser Matrix** | Chromium, Firefox & WebKit desktop + mobile + `3840px` checks | **PASS** | Zero overflow, JSON formatter, Media Studio & 4K verified |
| **Security & Dependency Patching** | Critical & High overrides patched (`body-parser`, `qs`, `ip-address`, `postcss`); `SEC-09` persistent | **PASS** | `0` Critical / `1` High (`zod@3`) / `2` Moderate (`minimatch` non-user glob) |
| **Documentation & Secrets Scan** | README, CHANGELOG, Architecture, Security, Limitations & checklists updated; `.env` excluded | **PASS** | Verified cleanly prior to push |
| **Explicit Approval Gate** | Owner acceptance testing on preview + explicit `main` merge sign-off | **PENDING** | Awaiting human release sign-off |

## Physical-Device Owner Acceptance Testing Checklist
- [ ] **iPhone Safari:** Install via *Share → Add to Home Screen*; confirm standalone launch & offline tool opening (`/tools/json-formatter`).
- [ ] **Android Chrome:** Accept standalone PWA install prompt, test `/pair` physical rear-camera QR scan + track release on close.
- [ ] **Touch & Virtual Keyboard:** Verify `MobileBottomNav` hides cleanly while typing in Drop/Board inputs and Touch swipe/pinch behavior in Image/PDF Studios.
- [ ] **Preview API Compatibility:** Confirm Drop/Board/Duel works via Render API; treat `/pair` on preview as staging-only until `@n1/api` `n1-v2` promotes to Render.
