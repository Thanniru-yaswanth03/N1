# N1 2.0 — Phase 17 Report: Offline PWA, Session Recovery & Privacy Center

> **Branch:** `n1-v2` (from Phase 16 checkpoint `5c44f0ff9c9d19933d644fd0542ead3ab864e4f8`; `main` untouched at `d559746`)
> **Status:** **COMPLETE** (zero new dependencies; all Phase 17 unit, typecheck, lint, production build, genuine Chromium offline E2E, session recovery, and desktop/mobile visual checks passing cleanly)

---

## 1. Key Deliverables

- **Installable Offline PWA (`apps/web/src/app/manifest.ts`, `apps/web/public/sw.js`, `apps/web/public/icon-{192,512}.png`):**
  - Added genuine standalone web app manifest with `192x192` & `512x512` maskable/any PNG icons and `favicon.svg`, plus `no-cache` headers for `/sw.js` in [next.config.mjs](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/next.config.mjs).
  - Implemented versioned Service Worker ([sw.js](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/public/sw.js), `2026-12-17-v1`) + shared policy validator ([sw-policy.ts](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/pwa/sw-policy.ts)) caching public shell routes, static assets, idle-warmed `CommandCenterDialog` chunks ([CommandPalette.tsx](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/ui/CommandPalette.tsx)), and optional worker packs (`/workers/pdf.worker.min.mjs`, SQLite WASM, Tesseract LSTM WASM cores).
  - Strictly excludes `/api/*`, `/ws/*`, `/d/*`, `/drop*`, `/board*`, `/duel*`, `/pair*`, `/admin*`, non-GET methods, authenticated headers, and sensitive query tokens from SW caching; cleanly gates network-dependent commands in Command Center ([search.ts](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/commands/search.ts)) and renders live `Offline` indicators in [Navbar.tsx](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/ui/Navbar.tsx) & [AppSidebar.tsx](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/shell/AppSidebar.tsx).
- **Opt-In Sanitized Session Recovery (`apps/web/src/lib/recovery/`, `workspace-store.ts`, `WorkspaceShell.tsx`, `GlobalServicesShell.tsx`):**
  - Persists non-sensitive Workspace layout/tab structure by default in IndexedDB (`n1_session_recovery_v1`) with `1h–168h` retention, explicit **opt-in** for private drafts & retained local file references, corrupt/expired recovery, missing-file reporting, accurate `interrupted` marking (never auto-repeating remote ops), secret/password/token/auth/clipboard stripping, and explicit **Restore Session / Start Fresh** actions.
- **Interactive Privacy Center (`/privacy`, `14.3 kB` route / `199 kB` First Load JS):**
  - Built [PrivacyCenterWorkbench.tsx](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/components/privacy/PrivacyCenterWorkbench.tsx) and [storage-audit.ts](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/lib/privacy/storage-audit.ts) reporting real `navigator.storage.estimate()`, 7-bucket local storage breakdown, optional offline pack downloads, session recovery controls, active-job/clipboard asset protection (`clearUnprotectedTemporaryAssets`), and updated technical disclosures (`bcryptjs` accuracy + honest private-mode caveats).

---

## 2. Post-Final-Edit Verification

- `pnpm --filter @n1/web test -- tests/phase17-pwa-recovery-privacy.test.ts`: **6 / 6 passed (`17ms`)** (manifest & PNG headers, SW deny-list/allowlist parity, secret stripping & opt-in draft/asset behavior, corrupt/expired/missing-asset & remote vs local interrupted jobs, active-job temporary asset protection, offline Command Center gating).
- `pnpm typecheck`, `pnpm lint` (`0` errors), `pnpm --filter @n1/web lint` (`0` errors), `pnpm build`: **60 / 60** static/dynamic routes compiled (`105 kB` shared First Load JS; `/privacy`: `14.3 kB` / `199 kB`).
- `pnpm exec playwright test tests/e2e/phase17-pwa-privacy.spec.ts --project=chromium`: **3 / 3 passed (`16.9s`)** verifying `/manifest.webmanifest` & `/icon-192.png`, active `/sw.js`, PDF worker pack install, genuine Chromium `setOffline(true)` reload + live JSON Formatter execution + `Ctrl+K` offline Drop gating, opt-in workspace recovery & secret exclusion + Start Fresh clear, and `390×844` mobile layout (`0` overflow) + granular clear.
- Visual screenshots captured & inspected: [privacy-desktop.png](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/screenshots/n1-v2-phase17/privacy-desktop.png), [privacy-mobile.png](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/screenshots/n1-v2-phase17/privacy-mobile.png).
