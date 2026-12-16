# N1 2.0 Test, Build, UI & Performance Results

> **Latest Verified Gate (`Phase 16` on `n1-v2`):** Post-final-edit checks (`pnpm --filter @n1/api exec vitest run tests/phase16-pair-security.test.ts` **2 / 2 passed (`155ms`)**, `pnpm --filter @n1/web exec vitest run tests/phase16-cross-pillar.test.ts` **4 / 4 passed (`15ms`)**, `pnpm typecheck`, root & web `lint` **0 errors**, `pnpm build` across **60 routes** with `105 kB` shared JS & `/pair` **`1.43 kB`** / **`107 kB`**, two-context Chromium E2E `tests/e2e/phase16-cross-pillar-pair.spec.ts` **2 / 2 passed (`19.3s`)** verifying QR pairing + replay/unauth rejections + mutual consent + WebRTC P2P text/PNG SHA-256 transfer -> Lens + Revoke, Image Studio -> Burn Drop -> single-burn Image Studio consume, locked Board permission denial (`allowParticipantEditing: false`), Host Board image insertion, and `390×844` mobile `/pair` `0` overflow; full cross-phase regression sweep deferred cleanly to **Phase 19**) are recorded in **[PHASE_16_REPORT.md](./PHASE_16_REPORT.md)**. Latest full monorepo & E2E baseline (`Phase 10`: **463 / 463** unit tests, **107 / 107** Playwright scenarios) lives in **[PHASE_10_REPORT.md](./PHASE_10_REPORT.md)** and earlier phases in [PHASE_15_REPORT.md](./PHASE_15_REPORT.md), [PHASE_14_REPORT.md](./PHASE_14_REPORT.md), [PHASE_13_REPORT.md](./PHASE_13_REPORT.md), [PHASE_12_REPORT.md](./PHASE_12_REPORT.md), [PHASE_11_REPORT.md](./PHASE_11_REPORT.md), [PHASE_09_REPORT.md](./PHASE_09_REPORT.md), [PHASE_08_REPORT.md](./PHASE_08_REPORT.md), [PHASE_07_REPORT.md](./PHASE_07_REPORT.md), [PHASE_06_REPORT.md](./PHASE_06_REPORT.md), and [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

---

## 1. Phase 04 Post-Final-Edit Verification Gate (`n1-v2`, Historical Comparison)

| Check Command | Result | Exact Observed Details |
|---|---|---|
| `pnpm typecheck` | **PASSED (`0`)** | All 5 TS workspace projects (`@n1/shared`, `@n1/config`, `@n1/validation`, `@n1/api`, `@n1/web`) clean (`0` errors) |
| `pnpm lint` (root ESLint) | **PASSED (`0`)** | `0` errors; `20` pre-existing `@typescript-eslint/no-explicit-any` warnings |
| `pnpm --filter @n1/web lint` | **PASSED (`0`)** | `0` errors; `4` pre-existing warnings |
| `pnpm -r --workspace-concurrency=1 test` | **PASSED (`0`)** | **28 files, 416 / 416 tests passed** (`@n1/validation` 43/43 [2 files], `@n1/api` 260/260 [16 files], `@n1/web` 113/113 [10 files, incl. `4` new `phase04-adaptive-shell.test.ts` checks]) |
| `pnpm build` | **PASSED (`0`)** | `@n1/{shared,config,validation,api}` compiled cleanly + Next.js `15.5.26` generated **49 / 49** static/dynamic pages |
| `pnpm exec playwright test --reporter=list` | **PASSED (`0`)** | **85 / 85 Chromium E2E tests passed (`3.4m`)** against built local `@n1/api` (`:5000`) & `@n1/web` (`:3000`) (`79` regression specs + `6` new `phase04-adaptive-shell.spec.ts` specs) |

### Production Route Bundle Sizes & Web Vitals (`pnpm build` + Chromium PerformanceObserver)
- **First Load JS shared by all:** `103 kB` (unchanged vs Phase 03 `103 kB`).
- **Route First Load JS (`1440×900` measured Web Vitals):**
  - Portal `/`: `151 kB` (`8.57 kB`) — `LCP 212 ms`, `CLS 0.0002`, click latency `33 ms`
  - `/tools`: `122 kB` (`3.92 kB`) — `LCP 376 ms`, `CLS 0.0023`, click latency `15 ms`
  - `/tools/[slug]`: `401 kB` (`277 kB`) — `/tools/image-converter`: `LCP 440 ms`, `CLS 0.0572`, click latency `10 ms`
  - `/drop`: `145 kB` (`11.3 kB`) — `LCP 356 ms`, `CLS 0.0025`, click latency `11 ms`
  - `/board`: `121 kB` (`3.02 kB`) — `LCP 356 ms`, `CLS 0.0041`, click latency `13 ms`
  - `/duel`: `118 kB` (`6.91 kB`) — `LCP 460 ms`, `CLS 0.0008`, click latency `11 ms`
  - `/board/[code]` `162 kB`, `/duel/[code]` `154 kB`, `/admin` `146 kB`, `/admin/login` `140 kB`, `/design-system` `166 kB`, `/d/[code]` `148 kB`, `/drop/success/[code]` `152 kB`.

### Cross-Browser (`Chromium`, `Firefox`, `WebKit`), 21-Viewport & Zoom Sweep (`156` Matrix Checks)
- **Cross-Browser Engine Verification (`chromium`, `firefox`, `webkit`):** Tested `7` routes (`/`, `/tools`, `/tools/json-formatter`, `/drop`, `/board`, `/duel`, `/admin/login`) at `1440×900` plus `390×844` mobile `/tools` across all three engines: `mobileBottomVisible: true`, `mobileOverflow: false`, `0` consoleErrors, `0` pageErrors, single `<main>` landmark preserved cleanly.
- **21-Viewport Sweep (`320×568` to `3840×2160` + `667×375` / `844×390` / `1180×820` landscape):** `maxOverflowPx: 0` and `0` failures across all `6` core routes (`126` viewport checks).
- **Zoom Checks (`125%`, `150%`, `200%` equivalent CSS widths):** `0 / 9` overflow failures on `/`, `/tools`, `/drop`.
- **Admin Light & Dark Theme Check:** Logged into `/admin`, toggled to `light` (`bodyBg: rgb(246, 247, 251)`), `scrollOverflow: false`.
- **Screenshots Saved & Visually Inspected (`12` PNGs):** Saved under `docs/screenshots/n1-v2-phase04/`.

---

## 2. Phase 03 Post-Final-Edit Verification Gate (`926b2cd`, Historical Comparison)

| Check Command | Result | Exact Observed Details |
|---|---|---|
| `pnpm typecheck` | **PASSED (`0`)** | All 5 TS workspace projects (`@n1/shared`, `@n1/config`, `@n1/validation`, `@n1/api`, `@n1/web`) clean (`0` errors) |
| `pnpm lint` (root ESLint) | **PASSED (`0`)** | `0` errors; `20` pre-existing `@typescript-eslint/no-explicit-any` warnings |
| `pnpm --filter @n1/web lint` | **PASSED (`0`)** | `0` errors; `4` pre-existing warnings |
| `pnpm -r --workspace-concurrency=1 test` | **PASSED (`0`)** | **27 files, 412 / 412 tests passed** (`@n1/validation` 43/43 [2 files], `@n1/api` 260/260 [16 files], `@n1/web` 109/109 [9 files, incl. `11` new `phase03-graphics-motion.test.ts` checks]) |
| `pnpm build` | **PASSED (`0`)** | `@n1/{shared,config,validation,api}` compiled cleanly + Next.js `15.5.26` generated **49 / 49** static/dynamic pages |
| `npx playwright test --reporter=list` | **PASSED (`0`)** | **79 / 79 E2E tests passed (`1.7m`)** against built local `@n1/api` (`:5000`) & `@n1/web` (`:3000`) (`72` existing + `7` new `phase03-spatial-motion.spec.ts` checks) |

### Bundle Budget, Lazy Chunk & Runtime WebGL Performance Measurements
- **Shared First Load JS Baseline vs Phase 03:** **`103 kB` -> `103 kB` (`+0 kB` change)**; ordinary tool pages (`/tools/[slug]`) **`400 kB` -> `400 kB` (`+0 kB` change)**; `/tools` `120 kB`, `/board` `121 kB`, `/board/[code]` `162 kB`, `/duel` `118 kB`, `/duel/[code]` `153 kB`, `/drop` `144 kB`, `/` `148 kB`, `/design-system` `165 kB`.
- **On-Demand Lazy Spatial & Motion Chunks (only loaded on `/` / `/design-system` with active WebGL; `0` bytes downloaded on `/tools/json-formatter`):** `5` chunks (`6337.js` `15,030 B`, `5485.js` `8,842 B`, `4fa2e750.js` `165,777 B`, `192f0001.js` `368,483 B`, `12311578.js` `393,266 B`) = **`951,398 B` (`929.1 KB` uncompressed)** response body bytes (`Content-Length` header streamed chunked, gzipped wire transfer not separately header-reported).
- **Measured Chromium WebGL Performance on `/` (`1440×900`, `Ultra` tier active):**
  - **LCP (`largest-contentful-paint`):** `192 ms` (`< 2.5s` target)
  - **CLS (`layout-shift`):** `0.0323` (`< 0.10` target; lowered from `0.1425` after repositioning `FirstUseGuide` below Hero)
  - **Active 3D Frame Time (60 `requestAnimationFrame` samples):** `16.67 ms` average, `16.80 ms` p95, **`~60 FPS`** sampled in headless Chromium. *(Note: headless Chromium ANGLE/SwiftShader timing is not a guarantee across all physical mobile GPUs.)*

### Multi-Viewport, Zoom, WebGL Fallback & Browser Verification (`161` Matrix Checks)
Executed Chromium sweep across **18 viewports** (`320×568`, `360×800`, `375×812`, `390×844`, `414×896`, `430×932`, `480×960`, `844×390`, `768×1024`, `820×1180`, `1024×768`, `1280×720`, `1366×768`, `1440×900`, `1920×1080`, `2560×1440`, `3440×1440`, `3840×2160`) on Dark + representative viewports on Light across `/`, `/drop`, `/board`, `/duel`, `/tools`, `/tools/json-formatter`, `/design-system` + `125%`, `150%`, `200%` zoom:
- **Horizontal Overflow (`scrollWidth - clientWidth > 2px`):** `0 / 161` (`+0` across zoom tests)
- **Multi-`<main>` Landmark Violations & Uncaught `pageerror`:** `0 / 161`
- **WebGL Failure / Context-Loss / Reduced-Motion Checks:** Blocked `getContext('webgl'|'webgl2')` -> automatic `'low'` SVG fallback; runtime `webglcontextlost` event -> automatic `'low'` fallback; OS `prefers-reduced-motion: reduce` -> forces `'reduced-motion'` over manual `'ultra'`; offscreen scroll & `visibilityState='hidden'` -> `data-render-paused="true"`.
- **Browser Binaries Note:** Chromium (`available: true`, `0` pageErrors); Firefox (`firefox-1543`) and WebKit (`webkit-2359`) Playwright binaries are not installed in this environment (`available: false`). Physical mobile hardware tests remain unrun locally.
- **Screenshots Saved & Inspected:** `6` PNGs under `docs/screenshots/n1-v2-phase03/`.

---

## 2. Phase 02 Post-Final-Edit Verification Gate (`b7c8ee7`, Historical Comparison)

| Check Command | Result | Exact Observed Details |
|---|---|---|
| `pnpm typecheck` | **PASSED (`0`)** | All 5 TS workspace projects (`@n1/shared`, `@n1/config`, `@n1/validation`, `@n1/api`, `@n1/web`) clean (`0` errors) |
| `pnpm lint` (root ESLint) | **PASSED (`0`)** | `0` errors; `20` pre-existing `@typescript-eslint/no-explicit-any` warnings |
| `pnpm --filter @n1/web lint` | **PASSED (`0`)** | `0` errors; `4` pre-existing warnings |
| `pnpm -r --workspace-concurrency=1 test` | **PASSED (`0`)** | **26 files, 401 / 401 tests passed** (`@n1/validation` 43/43 [2 files], `@n1/api` 260/260 [16 files], `@n1/web` 98/98 [8 files, incl. `11` new `phase02-design-system.test.ts` checks]) |
| `pnpm build` | **PASSED (`0`)** | `@n1/{shared,config,validation,api}` compiled cleanly + Next.js `15.5.26` generated **49 / 49** static/dynamic pages |
| `npx playwright test --reporter=list` | **PASSED (`0`)** | **72 / 72 E2E tests passed (`1.6m`)** against built local `@n1/api` (`:5000`) & `@n1/web` (`:3000`) (`68` Phase 01 regression specs + `4` new `phase02-design-system.spec.ts` specs) |

### Production Bundle, Font & Static Asset Measurements (`pnpm build`)
- **First Load JS shared by all:** `103 kB` (unchanged vs Phase 01 `103 kB`)
- **Route First Load JS Sizes:** `/` `139 kB` (`4.9 kB`), `/drop` `138 kB`, `/drop/success/[code]` `146 kB`, `/d/[code]` `141 kB`, `/board` `121 kB`, `/board/[code]` `162 kB`, `/duel` `119 kB`, `/duel/[code]` `132 kB`, `/tools` `120 kB`, `/tools/[slug]` `400 kB` (`276 kB`), `/admin` `138 kB`, `/admin/login` `133 kB`, `/design-system` `137 kB` (`7.63 kB`), `/help|/privacy|/terms` `130 kB`.
- **Bundled Variable WOFF2 Fonts (`apps/web/src/fonts/`):** `90,040 B` (`87.9 KB` raw total): `plus-jakarta-sans-latin-wght-normal.woff2` (`27,348 B`), `space-grotesk-latin-wght-normal.woff2` (`22,288 B`), `jetbrains-mono-latin-wght-normal.woff2` (`40,404 B`); **0** external Google Fonts network requests.
- **Compiled CSS Bundles (`apps/web/.next/static/css/`):** `78,099 B` + `1,341 B` (`79,440 B` / `77.6 KB` raw).
- **Static Vector Icons (`apps/web/public/`):** `favicon.svg` (`668 B`), `icon.svg` (`691 B`). Total `.next/static` footprint: `5,997,734 B` (`5.72 MB`, dominated by lazy `libheif` WASM bundle for `/tools/image-converter`).

### Multi-Viewport, Zoom, Theme & Accessibility Audit (`207` Matrix Checks)
Executed automated Chromium sweep across **18 viewports** (`320×568`, `360×800`, `375×812`, `390×844`, `414×896`, `430×932`, `480×960`, `844×390` landscape, `768×1024`, `820×1180`, `1024×768`, `1280×720`, `1366×768`, `1440×900`, `1920×1080`, `2560×1440`, `3440×1440`, `3840×2160`) on **Dark** and representative viewports (`320, 390, 768, 1440, 2560`) on **Light** across `9` core routes (`/`, `/drop`, `/board`, `/duel`, `/tools`, `/tools/json-formatter`, `/tools/image-converter`, `/admin/login`, `/design-system`), plus live Dark & Light Study Board rooms (`1280×800`) and `125%`, `150%`, `200%` zoom emulation:
- **Horizontal Overflow (`scrollWidth - clientWidth > 2px`):** `0 / 207` (`+0` across `125%`/`150%`/`200%` zoom & live Board rooms)
- **Multi-`<main>` Landmark Violations:** `0 / 207`
- **Bundled Font Load Checks (`document.fonts` `loaded > 0`):** `207 / 207` passed (`0` external Google Font requests)
- **Theme Initialization & Persistence (`data-theme`):** `207 / 207` matched target theme on first paint & reload without console/page errors (`0` console errors, `0` uncaught `pageerror`)
- **WCAG AA Token Contrast & Interactive Accessibility:** Verified mathematically in `phase02-design-system.test.ts` (`>= 4.5:1` for primary/secondary/muted inks & pillar text tokens in both Dark Obsidian and Light Mineral Paper themes) and via Playwright tests covering skip-link navigation, `Modal` focus trap + Shift+Tab wrap + Escape focus restoration, `Sheet` Escape dismissal, and `Ctrl+K` `CommandPalette` `<button role="option">` keyboard selection under `prefers-reduced-motion: reduce`.
- **Visual Screenshot Evidence:** `16` PNG captures saved and visually inspected under `docs/screenshots/n1-v2-phase02/`.
- **Hardware Coverage Caveat:** Emulated in headless Chromium across desktop, tablet, mobile, and landscape dimensions; physical iPhone Safari / Android device hardware testing remains unrun locally.

---

## 2. Phase 01 Post-Final-Edit Verification Gate (`5b30450`, Historical Comparison)

| Check Command | Result | Exact Details |
|---|---|---|
| `pnpm typecheck` | **PASSED (`0`)** | All 5 TS workspace projects (`@n1/shared`, `@n1/config`, `@n1/validation`, `@n1/api`, `@n1/web`) clean |
| `pnpm lint` (root ESLint) | **PASSED (`0`)** | `0` errors; `20` pre-existing `@typescript-eslint/no-explicit-any` warnings |
| `pnpm --filter @n1/web lint` | **PASSED (`0`)** | `0` errors; `4` warnings |
| `pnpm test` *(Run 1 — sequential)* | **PASSED (`0`)** | **25 files, 390 / 390 tests passed** (`@n1/validation` 43/43 [2 files], `@n1/api` 260/260 [16 files], `@n1/web` 87/87 [7 files]) |
| `pnpm test` *(Run 2 — sequential)* | **PASSED (`0`)** | **25 files, 390 / 390 tests passed** (`@n1/validation` 43/43, `@n1/api` 260/260, `@n1/web` 87/87 — zero flakes) |
| `pnpm build` | **PASSED (`0`)** | `@n1/{shared,config,validation,api}` compiled cleanly + Next.js `15.5.26` generated **49 / 49** static/dynamic pages |
| `npx playwright test --reporter=list` | **PASSED (`0`)** | **68 / 68 E2E tests passed (`2.1m`)** against built local `@n1/api` (`:5000`) & `@n1/web` (`:3000`) |
| `next dev` Network Routing Check | **PASSED (`0`)** | Verified live `/drop` creation & `/admin/login` under `next dev`: `http://localhost:5000/api/*` targeted (`0` Render requests) |

### Production Route Bundle Sizes (`pnpm build`)
- **First Load JS shared by all:** `103 kB`
- **Routes:** `/` `134 kB` (`4.78 kB` route JS), `/drop` `132 kB`, `/drop/success/[code]` `140 kB`, `/d/[code]` `136 kB`, `/board` `119 kB`, `/board/[code]` `161 kB`, `/duel` `118 kB`, `/duel/[code]` `132 kB`, `/tools` `118 kB`, `/tools/[slug]` `399 kB` (`275 kB` page JS including pure-client `dompurify`, `marked`, `pdf-lib`, `cron-parser`, `cronstrue`), `/admin` `133 kB`, `/admin/login` `128 kB`, `/design-system` `132 kB`, `/help|/privacy|/terms` `125 kB`.

### Multi-Viewport Responsive, Landmarks & Theme Verification (`132` Matrix Checks)
Executed Playwright verification across **18 viewports** (`320, 360, 375, 390, 430, 480, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560, 3440, 3840` px + `667×375` & `844×390` landscape) covering Dark + Light themes across core routes (`/`, `/drop`, `/board`, live `/board/[code]`, `/duel`, `/tools`, `/tools/json-formatter`, `/tools/cron-parser`, `/tools/image-converter`, `/design-system`, `/admin/login`):
- **Horizontal Overflow (`scrollWidth > clientWidth`):** `0 / 132`
- **Multi-`<main>` Landmark Violations:** `0 / 132`
- **Study Board `Share` Button Visibility Failures:** `0` (`>= 32px` inside viewport across all tested sizes `320px–3840px`)
- **Uncaught `pageerror` & Console Error Count:** `0 / 132`
- **Unintended `onrender.com` Requests:** `0 / 132`
- **Captured Phase 01 Visual Evidence:** `12` PNG screenshots saved and visually verified in `docs/screenshots/n1-v2-phase01/`.
- **Hardware Coverage Caveat:** Verified in headless Chromium desktop/mobile viewport emulation; physical iOS Safari / Android device hardware testing remains unrun locally.

---

## 3. Phase 00 Historical Baseline (Pre-Remediation Comparison)

> Recorded verbatim on `d559746` prior to Phase 01 remediation fixes:

| Check Command | Result | Exact Details |
|---|---|---|
| `pnpm typecheck` | **PASSED (`0`)** | All 5 TS packages (`@n1/shared`, `@n1/config`, `@n1/validation`, `@n1/api`, `@n1/web`) clean |
| `pnpm lint` (root ESLint) | **FAILED (`1`)** | **2 errors, 20 warnings** (`apps/api/src/services/drop.service.ts:562` `no-extra-boolean-cast`; `apps/web/tests/board-canvas.test.ts:140` `prefer-const`) |
| `pnpm --filter @n1/web lint` | **PASSED (`0`)** | 0 errors; 4 pre-existing `no-explicit-any` warnings (`ImagePdfTools.tsx`, `board-client.ts`, `duel-client.ts`) |
| `pnpm test` *(parallel `pnpm -r`)* | **FAILED (`1`)** | **CPU-contention flake:** `apps/web` `image-converter.test.ts:324` (`decodes genuine IMG_1001.HEIC`) exceeded Vitest `5000ms` default while `apps/api` tests ran simultaneously |
| `pnpm --filter @n1/validation test` *(sequential)* | **PASSED (`0`)** | **2 files, 43/43 tests passed** (`1.31s`) |
| `pnpm --filter @n1/web test` *(sequential)* | **PASSED (`0`)** | **6 files, 77/77 tests passed** (`7.20s`; cold `IMG_1001.HEIC` `3727ms`, 500-image split-ZIP `1535ms`) |
| `pnpm --filter @n1/api test` *(sequential)* | **PASSED (`0`)** | **15 files, 253/253 tests passed** (`51.00s`) |
| **Total Sequential Unit/Integration** | **373 / 373** | Passing sequentially; requires fixing `image-converter.test.ts:324` timeout under parallel load in Phase 01 |
| `pnpm build` | **PASSED (`0`)** | All 5 packages + Next.js `15.5.26` compiled (`3.9s`) -> 49 static/dynamic pages |

---

## 2. Production Bundle & Static Asset Audit (`pnpm build`)

- **Shared JS (all routes):** `102 kB`
- **Page First Load JS:** `/` `133 kB`, `/drop` `132 kB`, `/drop/success/[code]` `140 kB`, `/d/[code]` `136 kB`, `/board` `119 kB`, `/board/[code]` `160 kB`, `/duel` `118 kB`, `/duel/[code]` `132 kB`, `/tools` `118 kB`, `/tools/[slug]` `149 kB` (route JS `25.4 kB`), `/admin` `133 kB`, `/design-system` `131 kB`, `/help|privacy|terms` `124 kB`.
- **Disk Static Chunks (`apps/web/.next/static`):** **`5,156.7 KB` total**, dominated by lazy-loaded dynamic chunk `f677a1b4.2c0c804051a45b9f.js` (`3,148.9 KB` — `heic-to/csp` `libheif` WASM bundle), followed by `framework` (`213.9 KB`), shared chunks (`169.2 KB` + `169.0 KB`), and `main` (`127.7 KB`).

---

## 3. Full Playwright E2E Suite Baseline (`npx playwright test --reporter=list`)

Ran all **61 tests** against built local `@n1/api` (`:5000`, MongoDB connected) + built local `@n1/web` (`:3000`):
- **Result:** **45 passed, 16 failed (`8.7m`)**
- **Root Causes Verified From Error Context & Logs:**
  1. **`admin.spec.ts` (1 fail), `critical-file.spec.ts` (1 fail), `critical-text.spec.ts` (1 fail), `features.spec.ts` View/Burn/Delete (3 fail), `responsive-audit.spec.ts` Drop 430px/768px (2 fail) — 8 failures:**  
     `apps/web/next.config.mjs` did not read monorepo root `.env`, so the production `next build` baked in `https://n1-api.onrender.com` instead of `http://localhost:5000`. Consequently, E2E drop creation & admin login hit remote Render rather than local MongoDB (`getDropRecord` returned `null`; `forceExpireDrop` affected local DB only).
  2. **`board-multiplayer.spec.ts` (1 fail):**  
     Asserted `locator('text=Teacher').first()`, whereas live UI renders `👑 Host` after Study Board host-controls refactor (`test-results/.../error-context.md:38`).
  3. **`mobile-pillars.spec.ts:32` (1 fail) & `responsive-audit.spec.ts:76-81` Board 320/375/390/414/430/768px (6 fails) — 7 failures:**  
     `BoardHeader.tsx:706-716` applies `hidden sm:inline-flex` to `Share` (hidden `< 640px`), and at `768px` the non-shrinking `shrink-0` header pushes `Share` outside the right edge of the viewport (`element is outside of the viewport`).

---

## 4. 16-Viewport UI/UX, Accessibility & Performance Sweep (`252` Matrix Checks)

Executed Chromium audit across **18 viewports** (`320, 360, 375, 390, 430, 480, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560, 3440, 3840` px + `667×375` & `844×390` landscape) × **14 routes**, plus `390px` & `1366px` Light Theme audit (`75` PNGs saved to `docs/screenshots/n1-v2-baseline/`, `5.17 MB`):

- **Document `scrollWidth > clientWidth`:** `0 / 252` *(masked by `html, body { overflow-x: hidden }` in `globals.css:60`!)*.
- **Clipped Controls Extending Beyond Viewport:**
  - `/tools/json-formatter` at `320px`: `"Minify JSON"` button (`right: 327px`).
  - `/design-system` at `320px`: `"Audit Log"` tab (`right: 328px`).
- **Accessibility Violations:**
  - Nested `<main>` landmarks (`mainCount: 2`) on `/tools/*` (plus confirmed on live `/board/[code]` via E2E aria snapshot).
  - Mobile controls `< 40px` detected on **all 14 routes** (`Navbar` brand `68×32`, search `36×28`, theme `34×34`).
  - `loadedFontsCount: 0` on all 14 routes (`Inter`/`Satoshi`/`JetBrains Mono` falling back to system fonts).
- **Console / Network Errors:**
  - `16` console/network `401` errors on `/admin/login` (`GET https://n1-api.onrender.com/api/admin/auth/me` returning `401` unauthenticated).
  - Visual inspection of `w320__home.png`, `w390_light__tools.png`, `w1366_light__duel_code_.png`, `w390_light__tools_image_converter.png`, `w3440__home.png` confirmed: `FirstUseGuide` `×` button overlaps `FIRST VISIT` pill at `320px`, Duel Arena stays pitch black in Light Mode under a white navbar, and `ImageConverterTool` renders lazy loading placeholder at `250ms`.
- **Measured Local Page Load Timings (Chromium Navigation Timing API, avg across 18 viewports):**
  - `/`: `51ms` DCL, `170ms` Load (`228ms` max), `168ms` FCP
  - `/drop`: `33ms` DCL, `52ms` Load, `95ms` FCP
  - `/tools`: `21ms` DCL, `22ms` Load, `44ms` FCP
  - `/tools/image-converter`: `30ms` DCL, `36ms` Load, `70ms` FCP
  - `/board` & `/duel`: `27–29ms` DCL, `30–31ms` Load, `71–76ms` FCP
- **Hardware Coverage Caveat:** All measurements are headless Chromium desktop/mobile viewport emulations; physical iPhone iOS Safari / Android hardware testing was not run locally.
