# N1 2.0 — Isolated Staging Environment Setup (`n1-v2`)

This runbook documents the zero-additional-cost staging deployment connecting the **Vercel Preview** frontend (`n1-v2`) to an isolated **`n1-api-staging`** Render Free Web Service and a scoped **`n1_staging`** MongoDB Atlas database, leaving **`main`**, **production Render (`https://n1-api.onrender.com`)**, and **production Vercel (`https://n1-pi-eight.vercel.app`)** untouched.

---

## 1. Free-Tier Quota & Constraint Check

| Service | Plan / Quota Used | Staging Impact & Caveats |
|---|---|---|
| **MongoDB Atlas (existing M0 Free Cluster)** | `512 MB` total shared storage per M0 cluster, max `500` connections across DBs | Adding a separate logical database (`n1_staging`) on the existing M0 cluster costs **$0** and isolates collections completely from production (`n1_drop`). |
| **Render Free Web Services** | `750` free instance hours/month shared across free web services on an account | Running production + staging free services draws from the `750`-hour/month pool when both stay active (`31 × 24 = 744h` if never idle, though free web services spin down after `15m` of inactivity). Wake-up latency after sleep is ~30–50s, and `./storage/drops` resets on sleep/redeploy. |
| **Vercel Hobby / Team Preview** | Included branch previews (`n1-git-n1-v2-yash-529d.vercel.app`) | Setting `NEXT_PUBLIC_API_URL` scoped strictly to **Preview** avoids affecting Production; requires triggering one Preview redeploy so `next.config.mjs` bakes the new URL and `/api/:path*` rewrite. |

---

## 2. Step-by-Step Provisioning Guide (Owner Dashboard Actions)

### Step A — Isolated MongoDB Staging Database & User (Atlas M0)
1. Open **MongoDB Atlas** → select your existing free `M0` cluster.
2. Go to **Database Access** → **Add New Database User**:
   - **Authentication Method:** `Password`
   - **Username:** `n1_staging_user`
   - **Password:** Generate a strong random password (save temporarily in password manager; never commit to Git).
   - **Database User Privileges → Specific Privileges → Add Specific Privilege:**
     - **Role:** `readWrite`
     - **Database:** `n1_staging` *(Leave `Collection` blank so access applies to all collections inside `n1_staging`, and grant ZERO privileges on the production database.)*
3. Confirm **Network Access** includes `0.0.0.0/0` (already configured if production Render connects cleanly).
4. Build the staging connection string (explicitly include `/n1_staging` before `?` so Mongoose does not fall back to `test`):
   ```text
   mongodb+srv://n1_staging_user:<STAGING_DB_PASSWORD>@<YOUR_ATLAS_CLUSTER_HOST>/n1_staging?retryWrites=true&w=majority
   ```

### Step B — Separate Render Free Web Service (`n1-api-staging`)
1. Open **Render Dashboard** → **New +** → **Web Service** → select repository `Thanniru-yaswanth03/N1`.
2. Configure core settings (**do not modify `render.yaml` or `n1-backend-api`**):
   - **Name:** `n1-api-staging` *(renders at `https://n1-api-staging.onrender.com`)*
   - **Branch:** `n1-v2`
   - **Region:** Same region as your Atlas M0 cluster (`Oregon` / matches `render.yaml`)
   - **Runtime:** `Node`
   - **Instance Type:** **Free** (`$0/month` — do not enable billing/paid plans)
   - **Build Command:** `pnpm install && pnpm build:api`
   - **Start Command:** `pnpm start:api`
   - **Health Check Path:** `/health`
3. Add the following **Environment Variables** in Render (generate fresh staging-only values — never reuse production secrets):
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `STORAGE_DRIVER` = `local`
   - `LOCAL_STORAGE_PATH` = `./storage/drops`
   - `CLEANUP_INTERVAL_SECONDS` = `60`
   - `TOMBSTONE_RETENTION_SECONDS` = `86400`
   - `MONGODB_URI` = `mongodb+srv://n1_staging_user:<STAGING_DB_PASSWORD>@<YOUR_ATLAS_CLUSTER_HOST>/n1_staging?retryWrites=true&w=majority`
   - `CLIENT_URL` = `https://n1-git-n1-v2-yash-529d.vercel.app`
   - `API_URL` = `https://n1-api-staging.onrender.com`
   - `JWT_SECRET` = `<random 64-char hex, e.g. openssl rand -hex 32>`
   - `PASSWORD_PEPPER` = `<random 32+ char hex, e.g. openssl rand -hex 16>`
   - `ADMIN_USERNAME` = `admin_staging`
   - `ADMIN_PASSWORD` = `<strong 16+ char staging-only password>`
   - `ADMIN_API_KEY` = `<random 48+ char hex, e.g. openssl rand -hex 24>`
4. Click **Create Web Service** and wait for `GET https://n1-api-staging.onrender.com/health` to return `200` with `"database": "connected"`.

### Step C — Vercel Preview-Only `NEXT_PUBLIC_API_URL` & Redeploy
1. Open **Vercel Dashboard** → Team **`yash-529d`** → Project **`n1`** → **Settings** → **Environment Variables**.
2. Add or edit:
   - **Key:** `NEXT_PUBLIC_API_URL`
   - **Value:** `https://n1-api-staging.onrender.com`
   - **Environments:** Check **Preview** ONLY (optionally scope branch to `n1-v2`; **DO NOT check Production**).
3. Go to **Deployments** → find the latest `n1-v2` deployment → click **⋯** → **Redeploy** (ensures Next.js `next.config.mjs` bakes `https://n1-api-staging.onrender.com` into client bundles and `/api/:path*` rewrites).
4. Confirm production `https://n1-pi-eight.vercel.app` still targets `https://n1-api.onrender.com`.

---

## 3. Automated Deployed Staging Verification

Once `n1-api-staging` and the redeployed Vercel `n1-v2` preview are live, verify every REST route, `OPTIONS` CORS preflight, and WebSocket channel end-to-end without leaving secrets on disk:

```bash
STAGING_API_URL=https://n1-api-staging.onrender.com \
STAGING_WEB_ORIGIN=https://n1-git-n1-v2-yash-529d.vercel.app \
STAGING_ADMIN_USERNAME=admin_staging \
STAGING_ADMIN_PASSWORD='<staging-admin-password>' \
node scripts/verify-staging.mjs
```

The script verifies:
1. `GET /health` & `GET /api/v1/health` (MongoDB `n1_staging` connected).
2. Real `OPTIONS` CORS preflight responses for Board (`x-creator-token`, `x-client-id`, `x-board-participant-token`), Drop (`x-unlock-token`, `x-view-token`, `x-owner-token`, `x-deletion-token`, `x-drop-password`), Duel, Admin (`PATCH`, `x-admin-key`), and Pair (`x-pair-token`).
3. **Board:** `POST /api/board/rooms`, `GET /api/board/rooms/:code`, `PUT .../elements`, and `wss://.../ws/board` (`JOIN` → `ROOM_STATE`).
4. **Drop:** `POST /api/drop`, `GET /api/drop/:code/meta`, `GET /api/drop/:code`, and cleanup `DELETE /api/drop/:code`.
5. **Duel:** `POST /api/duel/rooms`, `GET /api/duel/rooms/:code`, `POST .../join`, and `wss://.../ws/duel` (`AUTH` → `LOBBY_STATE`).
6. **QR Pairing:** `POST /api/v1/pair/sessions`, `POST .../redeem`, `POST .../confirm` (`x-pair-token`), `wss://.../ws/pair` (`AUTH` → `SESSION_STATE`), and `POST .../revoke`. *(WebRTC P2P vs explicit Drop fallback should be checked interactively in two browsers via `/pair`.)*
7. **Admin & `SEC-09`:** `POST /api/admin/auth/login`, `GET /api/admin/auth/me`, `PATCH /api/admin/reports/000000000000000000000000` (`400 INVALID_ID` confirms `PATCH` + Bearer auth reach handler cleanly without mutating data), and `POST /api/admin/auth/logout` token revocation.
