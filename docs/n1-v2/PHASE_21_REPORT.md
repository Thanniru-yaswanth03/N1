# N1 2.0 — Phase 21: Privacy, Consistency & Usability Report

- **Branch:** `n1-v2-refinement` (from Phase 20 checkpoint `331a09b`)
- **Production & Rollback Preserved:** `main` (`4953841`) remains untouched.

## Summary of Changes

1. **Privacy & Terminology Accuracy**
   - Replaced `Encrypted Vault Conduit` -> `Create a share link` (`DropTransferVisual.tsx`), `Decrypt & download` -> `Unlock & download` (`drop/page.tsx`, `d/[code]/page.tsx`), and removed unsupported `end-to-end`, `client-side encryption` (outside File Studio AES-256-GCM), `Share without trace.`, `zero residue`, and `5 minutes to 7 days` wording across Homepage (`app/page.tsx`), `drop/page.tsx`, `d/[code]/page.tsx`, `drop/success/[code]/page.tsx`, `help/page.tsx`, `privacy/page.tsx`, `terms/page.tsx`, `admin/page.tsx`, `admin/login/page.tsx`, `design-system/page.tsx`, `MarkdownFormatterTool.tsx`, `TextTools.tsx`, `board-templates.ts`, `PortalQuickStudioDock.tsx`, `N1SpatialCore.tsx`, and `README.md`.
   - Documented actual Drop behavior: HTTPS transport, unencrypted temporary server storage (`15m–7d`), 12-round salted `bcryptjs` passphrases with scoped HMAC tokens, one-opening view limits, plain `localStorage` Recent Drops, and post-purge status/moderation records, while preserving accurate File Studio `AES-256-GCM` (`600,000`-iter `PBKDF2-HMAC-SHA-256`) claims.

2. **OCR, Recovery & Stale Future-Phase Cleanup**
   - Updated `offline-manager.ts` (`statusBadge` + `requiresNetwork: false`) and `PrivacyCenterWorkbench.tsx` so Local OCR Studio no longer displays `Network Only`, explaining WASM execution + one-time runtime/language traineddata fetches and conditional offline support.
   - Clarified Session Recovery boundaries in `PrivacyCenterWorkbench.tsx`, `/help`, and `ActivityDrawer.tsx` (default layout recovery, opt-in non-secret drafts & IndexedDB file refs with missing-file reporting, non-auto-resumed interrupted jobs); cleaned stale future-phase labels in `SafeFilePreview.tsx`, `PdfStudioInspectors.tsx`, and `renderer.ts`.

3. **Toolbox Catalog Cleanup (`app/tools/page.tsx`)**
   - Removed duplicate `Audio & Video Studio` (`Planned`) entry and stale `"remain planned for Phases 09–13"` copy; exposed all 6 live studios + N1 Flow alongside the 32 utilities.

4. **Workspace Duplicate & Shared Asset Ownership**
   - `workspace-store.ts` now clones serializable `instanceStates` cleanly into duplicated tabs while retaining referenced `AssetReference` IDs via `sharedAssetStore.retain(id, instanceId)` without copying binary blobs.
   - `asset-store.ts` tracks multi-owner `Set<string>` claims so closing one tab releases only its own claim until the final owner closes.
   - Heavy raw-File/Blob tools (`image-converter`, `jpg-to-pdf`, `image-compressor`, `image-resizer`, `jpg-to-png`, `webp-converter`) set `supportsStateDuplication: false` in `registry.ts` and render `"Open another ... instance"` in `WorkspaceShell.tsx`.

5. **Dashboard Accessibility & Platform Shortcuts**
   - Removed all nested `<Button>` inside `<Link>` elements in `DashboardShell.tsx` quick-launch items (single semantic `<Link>` focus stop per item).
   - Added hydration-safe `useCommandShortcutLabel.ts` (`Ctrl+K` default on SSR/Windows/Linux, switching after mount on macOS/iOS to `⌘K` / `Cmd+K (⌘K)`) across `Navbar.tsx`, `AppSidebar.tsx`, `DashboardShell.tsx`, `WorkspaceShell.tsx`, and `/help`.

## Verification Results (Post-Final-Edit)
- `pnpm build`: `60/60` routes built cleanly (`106 kB` shared First Load JS).
- `pnpm typecheck`, `pnpm lint`, `pnpm --filter @n1/web lint`: `0` errors.
- `@n1/web` Vitest (`phase21-privacy-and-usability.test.ts`, `phase17-pwa-recovery-privacy.test.ts`, `recent-drops.test.ts`): `17/17` passed.
- Focused Chromium Playwright (`phase21-consistency.spec.ts`, `phase06-workspace-dashboard.spec.ts`, `homepage-onboarding.spec.ts`, `mobile-pillars.spec.ts`, `phase17-pwa-privacy.spec.ts`): `19/19` passed (`46.3s`).

## Limitations
- Only focused unit and Chromium E2E suites ran in Phase 21; full historical monorepo test matrix and macOS/WebKit E2E runs are deferred to Phase 23 (macOS shortcut detection covered via unit tests).
