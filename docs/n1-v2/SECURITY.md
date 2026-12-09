# N1 Security Posture & Phase 00 Vulnerability Register

> Documents both verified existing defense-in-depth controls and confirmed Phase 00 vulnerabilities requiring remediation starting in Phase 01.

---

## 1. Verified Implemented Controls
- **HTTP Headers (`apps/api/src/security/middleware.ts`):** `helmet` (`nosniff`, `frameguard: deny`, `hidePoweredBy`, CSP), body size caps, and recursive `noSqlSanitizer` stripping `$`-prefixed & `.` keys across `body`, `query`, `params`.
- **Cryptography & Tokens (`apps/api/src/security/{tokens,passwords}.ts`):**
  - Cryptographically random 32-byte owner deletion tokens stored as SHA-256 (`timingSafeEqual` verify).
  - Unambiguous 32-char drop codes (`0x1f` bitmasking, zero modulo bias).
  - `bcryptjs` password hashing (`12` rounds); stateless HMAC unlock tokens capped to `min(1h, dropExpiresAt)`.
  - Salted SHA-256 IP hashing in rate limiters / blocklists / audit logs (raw IPs omitted from DB collections).
- **Upload & Download Safety (`mime-whitelist.ts`, `magic-bytes.ts`, `sanitization.ts`):**
  - Strict 13-extension whitelist, 31 dangerous double-extension blocklist, path traversal normalization, Windows reserved name stripping.
  - Downloads served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
  - Universal Image Converter processes 100% client-side with zero network uploads, XML plist parsing without `DOMParser` XXE risks, optional TIFF GPS IFD zero-wipe, and `20000` px / `100` MP safeguards.

---

## 2. Confirmed Vulnerabilities & Security Gaps (Phase 00 Findings)

| ID | Severity | Location | Verified Issue & Impact | Target Fix |
|---|---|---|---|---|
| **SEC-01** | **Critical (P0)** | `apps/api/src/routes/duel.router.ts:104-116`, `apps/api/src/websocket/duel.socket.ts:308-375` | `GET /duel/rooms/:code` and WS `LOBBY_STATE` / `OPPONENT_JOINED` leak secret `hostToken` / `playerToken` as `host.id` / `opponent.id`; WS `handleJoin` lets anonymous attackers hijack host or overwrite connected opponent. | Phase 01 |
| **SEC-02** | **High (P0)** | `apps/web/src/components/tools/impl/TextTools.tsx:619-630` | `MarkdownFormatterTool` injects raw user markdown directly into `dangerouslySetInnerHTML` without HTML escaping/sanitization (XSS risk on pasted content). | Phase 01 |
| **SEC-03** | **High (P0)** | `apps/api/src/routes/board.router.ts:183-310`, `apps/api/src/websocket/board.socket.ts:829-894` | `PUT /board/rooms/:code/elements` & `POST /clear` allow unauthenticated overwrites ignoring `allowParticipantEditing`; WS `STOP_PRESENTING` & `VIEWPORT_SYNC` lack role verification. | Phase 01 / 08 |
| **SEC-04** | **High (P0)** | `apps/api/src/config/env.ts:34-37` | Hardcoded fallback `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY` remain active even if omitted in `NODE_ENV=production`. | Phase 01 |
| **SEC-05** | **Medium (P0)** | `apps/api/src/routes/health.router.ts:38-47` | `GET /metrics` exposes heap, CPU, WS & active drop telemetry publicly without `requireAdminAuth`. | Phase 01 |
| **SEC-06** | **Medium (P1)** | `apps/api/src/security/magic-bytes.ts:115-118` | `.txt` files `< 4` bytes return `valid: true` before checking `MZ` (`4d 5a`) or `0x00` null bytes; `isValidTextBuffer` ignores HTML/UTF-8 checks. | Phase 01 |
| **SEC-07** | **Medium (P1)** | `apps/api/src/app.ts` & `drop.router.ts:178-183` | `app.set('trust proxy', ...)` missing; `x-forwarded-for` parsed manually in `drop`/`checkBlockedSource`, enabling rate-limit/blocklist header spoofing if directly exposed. | Phase 05 |
| **SEC-08** | **Medium (P1)** | `apps/api/src/routes/drop.router.ts:25-45` & `128-142` | Multer stages up to `10 × 50MB = 500MB` to disk before `200MB` service limit runs; URL query `token`/`password`/`owner_token` accepted (server log/Referer leak). | Phase 05 |
| **SEC-09** | **Medium (P1)** | `apps/api/src/services/admin.service.ts:129-132`, `admin.router.ts:311-325` | `listDrops` passes unescaped user `search` into `$regex` (ReDoS risk); invalid ObjectId on `PATCH /reports/:id` causes `CastError`; admin JWTs non-revocable on logout; `CORS` omits `PATCH` & custom auth headers (`middleware.ts:75-86`). | Phase 05 / 16 |
| **SEC-10** | **Low/Med (P2)** | `board.socket.ts:115, 424` | Kicks rely on self-reported `clientId`, trivially bypassed by clearing storage. | Phase 08 |

---

## 3. Environment Variables Inventory (No Secret Values Stored)

- **API (`apps/api`):** `NODE_ENV`, `PORT`, `API_URL`, `CLIENT_URL`, `MONGODB_URI`, `STORAGE_DRIVER`, `LOCAL_STORAGE_PATH`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `MAX_FILE_SIZE_BYTES`, `MAX_TOTAL_DROP_SIZE_BYTES`, `MAX_FILES_PER_DROP`, `MAX_TEXT_CHARACTERS`, `JWT_SECRET`, `PASSWORD_PEPPER`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `CLEANUP_INTERVAL_SECONDS`, `TOMBSTONE_RETENTION_SECONDS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `UPLOAD_RATE_LIMIT_WINDOW_MS`, `UPLOAD_RATE_LIMIT_MAX`, `UNLOCK_RATE_LIMIT_WINDOW_MS`, `UNLOCK_RATE_LIMIT_MAX`, `ENABLE_TEST_RATE_LIMITS`, `DISABLE_RATE_LIMITS`.
- **Web (`apps/web`):** `NEXT_PUBLIC_API_URL`, `NODE_ENV`.
