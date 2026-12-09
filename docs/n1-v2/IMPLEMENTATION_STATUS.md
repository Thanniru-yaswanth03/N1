# N1 2.0 Implementation Status & Prioritized Defect Backlog

> **Current Phase:** Phase 00 — Repository Audit, Safety, Architecture & GitHub Baseline (`COMPLETE` on `n1-v2`).  
> **Production Baseline (`main` @ `d559746`):** Live N1 v1.1 (`Drop`, `Board`, `Duel`, `Admin`, `32 Tools` including `Image Converter`). Zero N1 2.0 feature phases (`Phases 01–19`) have been implemented yet.

---

## 1. Module Implementation Census

| Pillar / Module | Baseline Status | Notes & Verified State |
|---|---|---|
| **Ephemeral Drop (`/drop`, `/d/[code]`)** | Implemented (v1) | File/text upload, bcryptjs password unlock, burn/view limits, owner delete, streaming ZIP, QR. **Defects:** 500MB Multer pre-staging vs 200MB cap; un-cleaned multi-file burns until `expiresAt`; stale copy claiming `Argon2id`. |
| **Study Board (`/board`, `/board/[code]`)** | Implemented (v1) | Canvas vector board, 9 presets, `/ws/board`, host controls, chat, hands, reactions. **Defects:** Header overflows `<= 768px`, Share hidden `< sm`, 60fps idle rAF loop, `CLAIM_HOST` omitted from Zod, `ELEMENT_CHANGE` unpersisted, SVG omits freehand strokes, hardcoded dark surfaces. |
| **Quably Duel (`/duel`, `/duel/[code]`)** | Implemented (v1) | Matchmaking queue, 10 categories (53 banked questions), 60s server timer, `/ws/duel`. **Defects:** REST/WS leak secret player tokens, WS join hijack risk, `activeRooms` leak, forfeit winner override bug, hardcoded dark surfaces. |
| **Developer Toolbox (`32` tools)** | Implemented (v1.1) | All 32 tools live in `@n1/web`. **Defects:** `MarkdownFormatterTool` XSS; `RegexTesterTool` infinite loop on zero-length matches; `CronParserTool` fake next runs; `JpgToPdfTool` natural dimensions bug; blob URL leaks; `320px` overflow on `json-formatter`. |
| **Universal Image Converter (`/tools/image-converter`)** | Implemented (v1.1) | HEIC/AAE/TIFF/BMP/WebP/PNG/JPG Worker + `heic-to/csp` + OPFS + split ZIP. **Defects:** `BeforeAfterModal` runs on main thread; `QueueList` `thumbMap` dep triggers redundant effect scheduling; cold WASM test `5s` timeout under parallel CPU load; no direct `.zip` drop ingestion; `IMG_O####.AAE` stem heuristic absent. |
| **Admin Console (`/admin`, `/admin/login`)** | Implemented (v1) | Drops moderation, abuse queue, IP blocklist, telemetry, audit logs. **Defects:** Unauthenticated `401` probe on `/admin/login` mount; `$regex` ReDoS in `listDrops`; `totalBytesStored` drift after admin delete; CORS lacks `PATCH` + headers. |
| **N1 2.0 Adaptive 3D, Fonts & Dual-Theme UI** | **Not Started (Planned)** | Scheduled for **Phases 02–04** (`loadedFontsCount: 0`, hardcoded dark styles, missing `prefers-reduced-motion`, nested `<main>`). |

---

## 2. Prioritized Defect Backlog for Phase 01+

### P0 — Critical Security & Data Integrity
1. **Duel Token Exposure & WS Session Hijacking:** `GET /api/duel/rooms/:code` (`duel.router.ts:104-116`) & WS `LOBBY_STATE`/`OPPONENT_JOINED` expose raw `hostToken`/`playerToken` as `host.id`/`opponent.id`; `handleJoin` (`duel.socket.ts:308-337`) allows anonymous host claim or overwriting opponent without valid token.
2. **Markdown Stored-Self/DOM XSS:** `MarkdownFormatterTool` (`apps/web/src/components/tools/impl/TextTools.tsx:619-630`) feeds unsanitized HTML via regexes into `dangerouslySetInnerHTML`.
3. **Unauthenticated REST Board Mutation & Auth Bypasses:** `PUT /api/board/rooms/:code/elements` & `POST /api/board/rooms/:code/clear` (`board.router.ts:183-310`) accept arbitrary unauthenticated edits ignoring `allowParticipantEditing` and never sync `/ws/board`; `STOP_PRESENTING` & `VIEWPORT_SYNC` (`board.socket.ts:829-894`) skip role verification.
4. **Hardcoded Production Secret Fallbacks:** `apps/api/src/config/env.ts:34-37` embeds fallback `JWT_SECRET`, `ADMIN_PASSWORD`, `ADMIN_API_KEY` without throwing on missing values in `NODE_ENV === 'production'`.
5. **Unauthenticated Metrics Exposure:** `GET /metrics` (`apps/api/src/routes/health.router.ts:38-47`) exposes process heap, CPU loadavg, and drop counts publicly without `requireAdminAuth`.
6. **Magic-Byte Short Buffer Bypass:** `apps/api/src/security/magic-bytes.ts:115-118` skips `MZ`/`0x00` checks when `.txt` upload `< 4` bytes.

### P1 — High Functional, CI, Privacy & Mobile UX Bugs
7. **Monorepo `.env` Loading Mismatch (`Next.js` vs `API`):** `apps/web/next.config.mjs` omits root `../../.env`, causing production local `next build && next start` to point `/api/*` at `Render` instead of local `5000` (breaking local full-stack E2E drop tests & throwing `401` on `/admin/login`).
8. **Root ESLint Errors Blocking `pnpm lint`:** `apps/api/src/services/drop.service.ts:562` (`no-extra-boolean-cast`) and `apps/web/tests/board-canvas.test.ts:140` (`prefer-const`).
9. **Regex Tester Main-Thread Freeze:** `DeveloperTools.tsx:755-760` infinite loop on zero-width `exec` matches (`a*`, `^`).
10. **Cron Parser Fake Output:** `DeveloperTools.tsx:1165-1171` always computes `now + i * 15m`.
11. **CORS `PATCH` & Custom Headers Block:** `apps/api/src/security/middleware.ts:75-86` omits `PATCH` (breaking `PATCH /admin/reports/:id`) and `x-admin-key`, `x-view-token`, `x-owner-token`, `x-creator-token`.
12. **`Study Board` Header Overflow & Missing Mobile Share (`responsive-audit` Failures):** `BoardHeader.tsx:172-259, 706-716` overflows at `768px` pushing `Share` off-screen and hides `Share` `< 640px`.
13. **`FirstUseGuide` Close Button Overlap (`w320__home.png`):** Close `×` overlaps `FIRST VISIT` pill badge at `320px`.
14. **WS Dead Code (`CLAIM_HOST`), Reconnect Race & Persistence Gaps:** `CLAIM_HOST` missing in `boardSocketClientMessageSchema` (`packages/validation/src/board.schema.ts:72-162`); `board/[code]/page.tsx:520` reconnects WS when `loading` changes; `ELEMENT_CHANGE` not persisted to Mongo.
15. **Multi-File Burn Orphan Files & Multer 500MB Disk Staging:** `ExpirationService` skips burned multi-file cleanup until `expiresAt`; Multer writes up to `10 × 50MB` before 200MB limit runs; `tmp/` staging never swept.
16. **`duel` Memory Leak & Forfeit Contradiction:** `duel.socket.ts:52` `activeRooms` never pruned; `OPPONENT_FORFEITED` contradicted by score-based `MATCH_FINISHED` winner.
17. **PDF XObject Dimension Bug & Blob URL Leaks:** `ImagePdfTools.tsx` sets A4 page dims as JPEG `/XObject` dims and leaves `URL.createObjectURL` unrevoked.

### P2 — Visual Polish, Accessibility & Performance
18. **Missing Local Webfonts (`loadedFontsCount: 0`):** Add self-hosted `Inter`, `Satoshi`, `JetBrains Mono`.
19. **Broken Light Theme Consistency:** Remove hardcoded `bg-black`/`text-white` in `Duel`, `Board`, `Tools` (`w1366_light__duel_code_.png`).
20. **Control Clipping & Tiny Mobile Touch Targets (`14/14` routes):** `json-formatter` (`320px`), `design-system` (`320px`), Navbar `< 40px` icon controls.
21. **Accessibility Landmarks & Focus Traps:** Fix nested `<main>` on `/tools/*` & `/board/[code]`, add `prefers-reduced-motion` support, focus traps, and `<button>` semantics.
22. **Unimplemented `S3StorageService` & `BoardCanvas` 60fps Idle Spin:** Replace always-on rAF loop with dirty rendering; implement R2/S3 driver matching `env.ts`; fix flaky 5s cold WASM test timeout (`image-converter.test.ts:324`).
