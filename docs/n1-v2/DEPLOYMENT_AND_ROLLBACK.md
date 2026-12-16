# N1 2.0 — Production Deployment & Rollback Runbook

> **CRITICAL RULE:** Production (`main` @ `d559746`) MUST NOT be modified or deployed automatically without separate explicit repository-owner approval.

---

## 1. Pre-Deployment Requirements & Environment Checklist

1. **Render API (`apps/api`, `render.yaml`):**
   - Ensure `NODE_ENV=production`, `PORT=10000`, `STORAGE_DRIVER=local`, `LOCAL_STORAGE_PATH=./storage/drops`.
   - Set **strong non-default cryptographic secrets** (enforced at boot by `buildApiEnv()`):
     - `JWT_SECRET` (>= 32 random chars, non-default)
     - `ADMIN_PASSWORD` (>= 12 chars, non-default)
     - `ADMIN_API_KEY` (>= 24 chars, non-default)
     - `PASSWORD_PEPPER` (>= 16 chars, non-default)
   - Verify `MONGODB_URI`, `CLIENT_URL=https://n1-pi-eight.vercel.app`, and `API_URL=https://n1-api.onrender.com`.
2. **Vercel Web (`apps/web`, `vercel.json`):**
   - Set `NEXT_PUBLIC_API_URL=https://n1-api.onrender.com` and build command `pnpm build:web` (`apps/web/.next`).
3. **Compatibility, Service Worker Updates & Ephemeral Disk Behavior:**
   - **Frontend / Backend Version Mismatch Safety:** Deploy **API (`@n1/api`) BEFORE Web (`@n1/web`)** cleanly so `/api/v1/pair*` and `RevokedToken` endpoints exist when new UI bundles go live. During brief rolling cutovers, existing Drop, Board, Duel & Admin `v1` endpoints remain backward compatible, and `X-N1-Deprecated-Auth` headers remain additive without breaking legacy share URLs.
   - **Service Worker Cache Transitions (`sw.js`):** Future releases bumping `SW_VERSION` / `SHELL_CACHE` keep running tabs stable without calling `skipWaiting()` mid-edit; users see *"N1 update ready — Update & Reload"*, which flushes opted-in session recovery snapshots before replacing old `n1-shell-*` caches while preserving downloaded `n1-offline-packs-*`.
   - **Render Ephemeral Drop Wipe Disclosure:** Restarting or redeploying Render (`STORAGE_DRIVER=local`) clears `./storage/drops`. Communicate maintenance windows transparently; MongoDB TTL cleanup reconciles stale Drop documents every `60s`.
   - **JWT Secret Rotation:** Rotating `JWT_SECRET` invalidates in-flight admin/drop-unlock HMAC tokens cleanly (re-login / re-enter Drop passphrase restores access).
4. **Verified Staging Preview & Zero-Cost Compatibility Testing:**
   - Vercel Scope / Project: `yash-529d` / `n1` (`https://n1-git-n1-v2-yash-529d.vercel.app`, protected by Vercel SSO).
   - **Important (`v1` vs `v2` API mismatch):** Live production `https://n1-api.onrender.com` runs `v1`, whose `Access-Control-Allow-Headers` rejects `x-creator-token`, `x-client-id`, `x-board-participant-token`, `x-pair-token`, `x-admin-key`, `x-view-token`, `x-owner-token`, and `PATCH`, and returns `404` on `/api/v1/pair/*`.
   - **Zero-Cost Isolated Staging Option A (Recommended):** Spin up a separate Render Free Web Service (`n1-api-staging`) tracking branch `n1-v2` against an isolated database namespace (`.../n1_staging`) on the existing MongoDB Atlas M0 cluster, with `CLIENT_URL=https://n1-git-n1-v2-yash-529d.vercel.app`, and set `NEXT_PUBLIC_API_URL=https://n1-api-staging.onrender.com` strictly on Vercel **Preview** scope (never Production). Full step-by-step instructions & live verification script (`scripts/verify-staging.mjs`): [STAGING_SETUP.md](./STAGING_SETUP.md).
   - **Zero-Cost Option B (Instant Local / Tunnel):** Run `@n1/api` (`n1-v2`) locally on `:5000` paired with `@n1/web` on `:3000` (or via ephemeral Cloudflare Quick Tunnel pointed at `NEXT_PUBLIC_API_URL` in Preview during active QA) so production Render (`https://n1-api.onrender.com`) stays completely isolated.

---

## 2. Controlled Release Promotion Steps (Upon Explicit Owner Approval)

1. Verify `n1-v2` CI/preview smoke tests on Vercel & confirm zero unpushed changes.
2. Fast-forward or merge `--no-ff` from `n1-v2` into `main` cleanly (`git switch main && git merge --no-ff n1-v2`), tag `v2.0.0`, and push `origin main`.
3. Watch Render deploy (`pnpm install && pnpm build:api && pnpm start:api`) and verify `GET https://n1-api.onrender.com/health` returns `200 OK`.
4. Watch Vercel production deploy (`pnpm build:web`) and verify `/`, `/tools`, `/workspace`, `/flow`, `/pair`, `/privacy`, `/manifest.webmanifest`, and `/sw.js`.

---

## 3. Immediate Rollback Procedure

If any critical regression appears post-promotion:
1. Revert `main` cleanly to previous verified v1.1 commit (`d559746924fb381411204cf7e4bbf3adff7c017e`) via `git revert` (never `push --force` shared branches!) OR roll back the active Vercel/Render deployment instant snapshot to the prior release.
2. Note: Render container restarts during rollback purge ephemeral local files in `./storage/drops`; MongoDB TTL cleanup handles orphan metadata on schedule (`60s` interval).
