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
3. **Compatibility & Migration Notes:**
   - File Studio upgrades containers to `N1ENC02` (`600k` PBKDF2 + AAD) while remaining 100% backward compatible with existing `N1ENC01` files.
   - Changing `JWT_SECRET` on Render invalidates active in-flight admin/drop-unlock HMAC tokens immediately (harmless across ephemeral Drops, users simply re-unlock with passphrase).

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
