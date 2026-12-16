# N1 2.0 — Final Security Audit Report (`PHASE 19`)

> Audited through commit checkpoint on `n1-v2` prior to Release Candidate closure. Covers backend REST/WS/MongoDB (`apps/api`), client sandboxing, crypto containers, Service Worker caching, and production dependency posture (`pnpm audit --prod`).

---

## 1. Security Finding Summary by Severity

| ID | Severity | Component | Audit Status & Resolution |
|---|---|---|---|
| **SEC-01** | Critical | Duel REST/WS (`duel.router.ts`, `duel.socket.ts`) | **Resolved (Phase 01):** Separated public `hostId`/`opponentId` from hashed credentials; enforced membership & single-settlement locks. |
| **SEC-02** | High | Markdown tool (`markdown-safe.ts`) | **Resolved (Phase 01):** `marked` + `DOMPurify` strict URI/HTML sanitization. |
| **SEC-03** | High | Study Board REST/WS (`board.*`) | **Resolved (Phase 01):** Creator token enforcement, host role validation, REST/WS state sync. |
| **SEC-04** | High | Secrets config (`env.ts`, `next.config.mjs`) | **Resolved (Phase 01):** Production startup fails fast on default/weak `JWT_SECRET`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `PASSWORD_PEPPER`. |
| **SEC-05** | Medium | `/metrics` endpoint (`health.router.ts`) | **Resolved (Phase 01):** Protected with `requireAdminAuth`. |
| **SEC-06** | Medium | Magic bytes (`magic-bytes.ts`) | **Resolved (Phase 01):** Fixed `< 4`-byte `.txt` validation bypass. |
| **SEC-07** | Medium | Proxy/Rate Limit (`app.ts`) | **Resolved (Phase 01):** Explicit `trust proxy` configuration before IP extraction. |
| **SEC-08** | Medium | Legacy URL query tokens (`drop.router.ts`, `board.router.ts`) | **Partially Mitigated / Documented Residual Risk:** Frontend clients exclusively use scoped `x-*` headers; backend flags legacy query tokens with `X-N1-Deprecated-Auth: query-token`. Preserved for short-lived browser direct download `<a href>` links and backward compatibility; hard removal postponed past RC release to avoid breaking bookmarked active links. |
| **SEC-09** | Medium | Admin JWT Logout Revocation (`admin.service.ts`, `revoked-token.model.ts`, `admin.router.ts`) | **Resolved Across Restarts (Phase 19 Pre-Launch):** Admin tokens embed `jti: crypto.randomUUID()`, `POST /api/admin/auth/logout` persists `{ tokenKey, expiresAt }` into MongoDB `RevokedToken` TTL collection (with in-memory cache fallback when disconnected), and fresh `AdminService` restarts reject replayed tokens cleanly (`401 ADMIN_UNAUTHORIZED`). |
| **SEC-10** | Low/Med | Board Participant Kick (`board.socket.ts`, `board-client.ts`) | **Resolved (Phase 08):** Server-issued HMAC `x-board-participant-token` + salted IP-hash kick persistence (exempting legitimate non-kicked host creators; shared NAT IPs share kick defense risk if kicked from a shared LAN). |
| **SEC-11** | Low/Med | File Studio Encryption (`file-studio/engine.ts`) | **Hardened (Phase 19):** Raised PBKDF2-HMAC-SHA-256 default from `210,000` -> **`600,000`** iterations and added **`N1ENC02`** AES-GCM `additionalData` binding on unencrypted header metadata (preventing filename/KDF-header tampering) while preserving `N1ENC01` read compat. |
| **SEC-12** | Low/Med | Flow/Preset Persistence & Sandbox (`library-sanitizer.ts`, `playground-sandbox.ts`) | **Hardened (Phase 19):** Enforced explicit per-node config key allowlists atop secret/JWT/PEM scrubbing; Code Sandbox runs inside opaque `null`-origin `<iframe sandbox="allow-scripts">` with strict CSP (`connect-src 'none'`). |
| **SEC-13** | Medium | Service Worker Cache Boundary (`sw.js`, `sw-policy.ts`) | **Verified (Phase 17–19):** Explicit deny-list blocks `/api/*`, `/ws/*`, `/d/*`, `/drop*`, `/board*`, `/duel*`, `/pair*`, `/admin*`, non-GET methods, auth headers, and sensitive query tokens from entering `CacheStorage`. |

---

## 2. Production Dependency Vulnerability Audit (`pnpm audit --prod --json`)

- **Closed Before RC Gate Closure:**
  - `next`: `15.5.26` -> `15.5.31` (closed Critical `GHSA-2464-fhr4-w9xw` & SVG/Image advisories).
  - `mongoose` (`^9.12.2` pulling `mongodb >=7.8.0`), `multer` (`^2.5.0`), `ws` (`^8.23.0`).
  - `pnpm.overrides` applied cleanly in root `package.json`: `body-parser >=1.20.9` (`GHSA-27r3-jxmh-p828`), `qs >=6.16.1` (`GHSA-6pq8-jhm2-2vcw`), `ip-address >=10.7.4` (`GHSA-rxp7-6hxx-x8q5`), and `postcss >=8.5.23` (`GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`).
- **Residual Accepted Production Findings (`0` Critical, `1` High, `2` Moderate):**
  - `GHSA-mrhx-c7xc-m3w5` (**High**, `zod <4.6.6`, path `apps__api>zod`, currently `zod 3.24.2`): Memory exhaustion on unbounded nested collections. **Mitigation:** API enforces `1–2 MB` Express body limits, bounded array element caps in Zod schemas, and Zod 4 requires breaking schema migration — safely mitigated for RC, scheduled post-v2.
  - `GHSA-g3hv-75wg-m249` (**Moderate**, `minimatch <11.0.1`, path `apps__api>archiver>readdir-glob>minimatch`) & `GHSA-c859-jr93-m5j4` (**Moderate**, `minimatch <=11.0.7`, same path): Glob ReDoS/match nuance in `readdir-glob`. **Mitigation:** `archiver` packages explicit server-generated file paths only (`fs` IDs) — user-supplied globs are never passed to `minimatch`. Zero runtime exploitability; `minimatch@11` override intentionally avoided to prevent `readdir-glob` API breakage.

---

## 3. Dependency Licensing & Notices

Production packages use permissive (`MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`, `0BSD`) plus dual/weak-copyleft licenses (`MPL-2.0 OR Apache-2.0` on `dompurify`; `LGPL-3.0` on client dynamically imported `heic-to` and `@breezystack/lamejs`; `EPL-2.0 OR GPL-3.0-or-later` on transitive `elkjs` inside `mermaid`). Required notices (including Tesseract Apache-2.0 license in `apps/web/public/workers/tesseract/LICENSE`) remain bundled intact. Root repository `LICENSE` selection remains intentionally unset until owner designation.
