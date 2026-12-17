# N1 2.0 — Phase 20: Critical Functionality Fixes Report

- **Branch:** `n1-v2-refinement` (branched from `main` at `4953841cbba81ddcde5357036fe976d81cfc1468`)
- **Production & Rollback Preserved:** `main` (`4953841cbba81ddcde5357036fe976d81cfc1468`) and v1.1 rollback (`d559746924fb381411204cf7e4bbf3adff7c017e`) remain untouched.

## Root Causes & Fixes

### 1. Drop — Enforce Max View Limit (One-Opening Semantics) + Manual Delete Fix
- **Root Cause:** `unlockDrop()` issued reusable `session` tokens before view consumption, `apps/web/src/app/d/[code]/page.tsx` cached `n1_vt_${code}` in `sessionStorage`, and HTTP responses lacked explicit `no-store` caching headers—allowing refresh + re-unlock to bypass `max_views = 1`. Separately, `apiClient.deleteDrop()` rejected `200 { success: true }` responses lacking `json.data`.
- **Fix:**
  - `apps/api/src/security/tokens.ts`: Split `UnlockTokenScope` (`'session' | 'download'`, `download` max 15m TTL capped by `dropExpiresAt`); `verifyUnlockToken(..., requiredScope)` rejects `download` tokens on `session` endpoints.
  - `apps/api/src/services/drop.service.ts`: `unlockDrop()` verifies password, validates active status (`assertDropActive`), atomically consumes 1 view or burns (`getDrop` -> `atomicIncrementViewIfAllowed` / atomic burn) before releasing content, and mints a `download`-scoped token when `drop.passwordHash && drop.viewLimit !== null`. Direct un-tokenized file/ZIP downloads on view-limited drops also check `atomicIncrementViewIfAllowed`.
  - `apps/api/src/routes/drop.router.ts`: Added `Cache-Control: no-store, no-cache, must-revalidate, private` & `Pragma: no-cache` headers on Drop read/unlock/download endpoints.
  - `apps/web/src/app/d/[code]/page.tsx`, `apps/web/src/app/drop/page.tsx`, `apps/web/src/lib/api-client.ts`: Disabled `sessionStorage` replay when `requiresPassword` is true, used `cache: 'no-store'`, clarified one-opening vs multi-file/ZIP copy, and fixed `deleteDrop()` success check (`!res.ok || !json?.success`).

### 2. Duel — Unique Question Selection & Question Bank Expansion
- **Root Cause:** `sampleDuelQuestions()` padded pools using `-dupN` clones, `createDuelRoomSchema` restricted UI counts `[3, 20]` to `[5, 15]`, and small category/difficulty pools caused duplicate questions.
- **Fix:**
  - `apps/api/src/services/duel-question-bank.ts`: Added `normalizeQuestionContentKey()` deduplicating normalized prompt + `codeSnippet`, sampled strictly without replacement matching category + difficulty, and added distinct questions (`python` +7, `java` +8, `javascript` +11, `sql` +6, `brain-puzzles` +1).
  - `packages/validation/src/duel.schema.ts`, `packages/shared/src/types/duel.ts`, `apps/api/src/models/duel-room.model.ts`, `apps/api/src/services/duel-room.service.ts`, `apps/web/src/components/duel/DuelLobby.tsx`: Aligned `createDuelRoomSchema` to `min(3).max(20)` matching the UI buttons, stored server-side `requestedQuestionCount` with `min: 1` DB schema for shortened rounds, and displayed shortened-round notice in `DuelLobby`.

### 3. Duel — Synchronized Rematch Lifecycle
- **Root Cause:** Rematch previously created an unpopulated room without issuing authenticated tokens to existing players, forcing both back to nickname entry and risking duplicate room creation on rapid clicks.
- **Fix:** `duelRoomService.createRematch()` preserves host & opponent names/colors with fresh IDs and token hashes and resets scores/answers. `duelWebSocketManager` uses `rematchCreating` / `rematchNextCode` guards and delivers per-player `sessionToken` exclusively over each player's authenticated WebSocket; client stores `duel_token_${nextRoomCode}` & `duel_name_${nextRoomCode}` before routing to `/duel/${nextRoomCode}`, with `rematchAccepting` lock in `DuelResults.tsx`.

### 4. Developer Studio — Idempotent SQLite Starter Seed & Error Clearing
- **Root Cause:** Rerunning starter SQL risked re-inserting duplicate `slug` rows or conflicting with user edits, while failed SQL queries left prior `Result Set #1` visible.
- **Fix:** `sqlite-client.ts` now uses `INSERT OR IGNORE INTO tools_catalog`; `SqliteStudioPanel.tsx` calls `setExecution(null)` in the execution error `catch` path.

## Verification Results (Post-Final-Edit)
- `pnpm build`: Passed (`60/60` Next.js routes, `106 kB` shared First Load JS).
- `pnpm typecheck`: Passed (`0` errors across all 5 packages).
- `pnpm lint` & `pnpm --filter @n1/web lint`: Passed (`0` errors; pre-existing warnings only).
- `pnpm --filter @n1/validation test`: `43/43` passed (2 files).
- `pnpm --filter @n1/api test tests/phase20-functionality-fixes.test.ts tests/drop-retrieval.test.ts tests/duel.test.ts tests/duel-matchmaking.test.ts tests/security-hardening.test.ts`: `89/89` passed (5 files).
- `pnpm --filter @n1/web test tests/phase20-sqlite-and-duel-ui.test.ts`: `1/1` passed (1 file).
- Focused Playwright E2E (`tests/e2e/phase20-fixes.spec.ts`, `tests/e2e/features.spec.ts`, `tests/e2e/duel-multiplayer.spec.ts`, `tests/e2e/phase10-developer-studio.spec.ts`, Chromium): `15/15` passed (`44.9s`).

## Limitations & Scope Notes
- Only targeted unit/integration suites and 4 focused Chromium Playwright specs ran in Phase 20 (full historical 500+ suite and Firefox/WebKit matrix were not re-run).
- Production deployment (`main` / Render / Vercel) was intentionally not modified; changes await review on `n1-v2-refinement`.
