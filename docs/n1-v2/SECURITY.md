# N1 Security Posture & Vulnerability Register

> Updated through **Phase 17 (`n1-v2`)**. Documents verified defense-in-depth controls, Phase 01, Phase 08, Phase 16 & Phase 17 security controls (`SEC-01`–`SEC-07`, `SEC-10`, QR Pairing authorization, SW cache exclusions & sanitized opt-in session recovery complete; `SEC-08` query-token deprecation active; `SEC-09` tracked cleanly for Phase 19 server revocation hardening), and Studio isolation boundaries ([PHASE_17_REPORT.md](./PHASE_17_REPORT.md)).

---

## 1. Verified Implemented Controls
- **HTTP Headers & Proxy Trust (`apps/api/src/security/middleware.ts`, `app.ts`):** `helmet` (`nosniff`, `frameguard: deny`, `hidePoweredBy`, CSP), `trust proxy` enabled cleanly, CORS configured for explicit origins + `PATCH` + `x-admin-key`/`x-view-token`/`x-owner-token`/`x-creator-token`, and recursive `noSqlSanitizer`.
- **Cryptography & Tokens (`apps/api/src/security/{tokens,passwords}.ts`):**
  - Cryptographically random 32-byte owner deletion tokens stored as SHA-256 (`timingSafeEqual` verify).
  - Unambiguous 32-char drop codes (`0x1f` bitmasking, zero modulo bias).
  - `bcryptjs` password hashing (`12` rounds); stateless HMAC unlock tokens capped to `min(1h, dropExpiresAt)`.
  - Salted SHA-256 IP hashing in rate limiters / blocklists / audit logs (raw IPs omitted from DB collections).
- **Upload, Markdown & Client Safety (`mime-whitelist.ts`, `magic-bytes.ts`, `markdown-safe.ts`):**
  - Strict 13-extension whitelist, 31 dangerous double-extension blocklist, `< 4`-byte `.txt` signature + `0x7f`/UTF-8 validation, path traversal normalization, early `200MB` cumulative upload abort guard, atomic multi-file burn cleanup.
  - Downloads served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
  - `MarkdownFormatterTool` strictly sanitized via `marked` + `DOMPurify` (stripping inline JS schemes, `<script>`, event handlers).
  - **N1 QR Device Pairing & Cross-Pillar Handoffs (`Phase 16`, `/pair`, `pair.router.ts`, `pair.socket.ts`):** Pairing issues unambiguous `6`-char codes paired with single-use 16-byte SHA-256-hashed QR nonces (`TTL 60–300s`), rate-limited redemption (`5 attempts / 5 min`), `5`-failure brute-force session revocation, `x-pair-token` HMAC/SHA-256 authentication blocking unauthenticated signaling probes (`401`/`403`) & replays (`409`), and server-enforced mutual two-device confirmation before `/ws/pair` relays WebRTC `SDP_OFFER`/`SDP_ANSWER`/`ICE_CANDIDATE`. Board cross-pillar image insertion validates strict PNG/JPEG/WebP data URLs (`<= 650 KB`), honors `allowParticipantEditing` + host role, and `d/[code]` caches burn-after-reading reads in RAM so studio switches never consume burn drops twice.
  - **Offline Service Worker & Session Recovery (`Phase 17`, `sw.js`, `sw-policy.ts`, `session-recovery.ts`, `storage-audit.ts`):** `/sw.js` strictly bypasses `/api/*`, `/ws/*`, `/d/*`, `/drop*`, `/board*`, `/duel*`, `/pair*`, `/admin*`, non-GET methods, authenticated headers, and sensitive query parameters. `sanitizeRecoverySnapshot` strips passwords, passphrases, secrets, tokens, auth headers, JWT/Bearer/PEM values, and clipboard payloads, persists drafts/file refs only under explicit opt-in, never auto-repeats network operations, and protects assets owned by active jobs or clipboard handles during Privacy Center cleanup.

---

## 2. Vulnerability Register & Phase 01 Remediation Status

| ID | Severity | Location | Issue & Verification | Status |
|---|---|---|---|---|
| **SEC-01** | **Critical (P0)** | `duel.router.ts`, `duel.socket.ts`, `duel-room.service.ts` | Separated public `hostId`/`opponentId` from secret `hostToken`/`sessionToken` (hashed at rest); added WS reconnect validation & `SUBMIT_ANSWER` serialization. Verified by `phase01-security.test.ts`. | **Remediated (Phase 01)** |
| **SEC-02** | **High (P0)** | `apps/web/src/lib/markdown-safe.ts`, `TextTools.tsx` | Replaced unsanitized HTML regexes with `marked` + `DOMPurify` sanitizer (`ALLOWED_URI_REGEXP`). Verified by unit & E2E XSS tests. | **Remediated (Phase 01)** |
| **SEC-03** | **High (P0)** | `board.router.ts`, `board.socket.ts`, `board.schema.ts` | Enforced creator tokens on REST `PUT`/`clear` (synced to WS), role checks on `STOP_PRESENTING`/`VIEWPORT_SYNC`, & `CLAIM_HOST` Zod schema. Verified by `phase01-security.test.ts`. | **Remediated (Phase 01)** |
| **SEC-04** | **High (P0)** | `apps/api/src/config/env.ts`, `.env.example`, `next.config.mjs` | Exported `buildApiEnv()` throwing on missing/default secrets when `NODE_ENV === 'production'`; isolated `apps/web` from private server env vars. | **Remediated (Phase 01)** |
| **SEC-05** | **Medium (P0)** | `apps/api/src/routes/health.router.ts` | Guarded `/metrics` / `/api/health/metrics` with `requireAdminAuth`, keeping `GET /health` minimal for uptime monitors. Verified in `health.test.ts`. | **Remediated (Phase 01)** |
| **SEC-06** | **Medium (P1)** | `apps/api/src/security/magic-bytes.ts` | Fixed `< 4`-byte `.txt` signature/null/DEL (`0x7f`)/UTF-8 validation bypass. Verified in `phase01-security.test.ts`. | **Remediated (Phase 01)** |
| **SEC-07** | **Medium (P1)** | `apps/api/src/app.ts`, `drop.router.ts` | Configured Express `trust proxy` consistently before rate limiters & IP extraction. | **Remediated (Phase 01)** |
| **SEC-08** | **Medium (P1)** | `apps/api/src/routes/{drop,board}.router.ts`, `storage.service.ts` | Enforced cumulative `200MB` cap early during multipart handling, swept `tmp/` orphans, & finalized burned multi-file cleanup. **Phase 08 audit:** Legacy query-param drop/board tokens (`?token=`, `?owner_token=`, `?password=`) now emit `X-N1-Deprecated-Auth: query-token` warning headers and frontend callers strip URL credentials cleanly in favor of `x-*` request headers while preserving backward-compatible share links until Phase 19 hard removal. | **Remediated + Deprecation Header Active (Phases 01 & 08)** |
| **SEC-09** | **Medium (P1)** | `admin.service.ts`, `admin.router.ts`, `middleware.ts` | Escaped `$regex` in `listDrops`, validated ObjectId on `PATCH /reports/:id`, added CORS `PATCH` + headers. *Server-side admin JWT revocation on logout deferred to Phase 19 security audit.* | **Mostly Remediated (Phase 01)** |
| **SEC-10** | **Low/Med (P2)** | `apps/api/src/{security/tokens.ts,websocket/board.socket.ts,routes/board.router.ts}`, `apps/web/src/lib/board-client.ts` | Issued HMAC-SHA256 `participantToken` credentials (`bp_*` IDs + `x-board-participant-token` header & WS `ROOM_STATE`/`JOIN`), blocked socket identity swaps, and persisted salted IP kick hashes alongside participant tokens so clearing `localStorage`/changing `clientId` cannot bypass a host kick (while exempting verified creators and distinct non-kicked peers). Verified by `phase08-sec10-board-kick.test.ts` (`2/2` tests). | **Remediated (Phase 08)** |

---

## 3. Production Operational Note (Historical SEC-01 & Secret Env Vars)
- Before deploying `n1-v2` to production (`main` / Render), ensure Render environment variables set non-default, strong values for `JWT_SECRET`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, and `PASSWORD_PEPPER` (production startup now refuses insecure defaults under `SEC-04`).
- Duel rooms have ephemeral TTLs (`duel_rooms`), so rotating server secrets / waiting out room TTL cleanly invalidates any pre-Phase 01 exposed Duel session tokens without breaking existing persistent drops if `JWT_SECRET` rotation is planned carefully.

---

## 3. Environment Variables Inventory (No Secret Values Stored)

- **API (`apps/api`):** `NODE_ENV`, `PORT`, `API_URL`, `CLIENT_URL`, `MONGODB_URI`, `STORAGE_DRIVER`, `LOCAL_STORAGE_PATH`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `MAX_FILE_SIZE_BYTES`, `MAX_TOTAL_DROP_SIZE_BYTES`, `MAX_FILES_PER_DROP`, `MAX_TEXT_CHARACTERS`, `JWT_SECRET`, `PASSWORD_PEPPER`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `CLEANUP_INTERVAL_SECONDS`, `TOMBSTONE_RETENTION_SECONDS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `UPLOAD_RATE_LIMIT_WINDOW_MS`, `UPLOAD_RATE_LIMIT_MAX`, `UNLOCK_RATE_LIMIT_WINDOW_MS`, `UNLOCK_RATE_LIMIT_MAX`, `ENABLE_TEST_RATE_LIMITS`, `DISABLE_RATE_LIMITS`.
- **Web (`apps/web`):** `NEXT_PUBLIC_API_URL`, `NODE_ENV`.
