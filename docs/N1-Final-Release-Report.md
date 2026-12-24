# N1 Final Release Report (Stabilization Passes 1–4.1 + Phases 41–42)

**Branch:** `n1-v2-refinement` (all changes kept local and unstaged — nothing staged, committed, pushed, merged, or deployed)  
**Date:** 24 December 2026  
**Source audit:** [docs/N1-Release-Audit.md](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/N1-Release-Audit.md)  
**Optional TURN setup:** [docs/VOICE_TURN_SETUP.md](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/VOICE_TURN_SETUP.md)

## Final Decision & Release Recommendation

**READY FOR PREVIEW WITH DOCUMENTED LIMITATIONS**

All 18 original release-audit findings (`N1-01`–`N1-18`) remain resolved locally, Phase 41 (**Study Board Live Voice Chat**) is complete, Phase 42 resolved multi-peer initial offer glare/early-signal drops, and Final Pre-Commit Verification resolved duplicate Unified Plan audio transceivers during Listen-only / mixed joins and confirmed `image-converter.test.ts:324` (`libheif` WASM decode) is a pure runtime headroom issue (passed solo in `13.88s`, timeout raised to `45s` with all assertions intact). **Full 5-person WebRTC mesh (`20/20` peer endpoints = `10/10` unique bidirectional links)** reached **`4/4` connected peers, `maxTransceiversPerPeer: 1` on ALL 5 users, `[1, 1, 1, 1]` after repeated Listen-only ↔ Mic upgrades, `3/3` bidirectional chat deliveries during active voice, and real decoded `totalAudioEnergy` (`1.40`–`3.00`) on all 5 peers**. **`@n1/web` passed 39/39 files (289/289 tests)** and **`@n1/api` passed 22/22 files (304/304 tests)**. Physical iOS/Android hardware acoustics, cross-network/symmetric-NAT/TURN relays, and native hardware H.264 MP4 encoding remain before claiming production readiness.

---

## 1. Executive Summary

Across four focused stabilization passes on `n1-v2-refinement`:
- **Pass 1** fixed mobile layout drift (`N1-02`), Presets clipping (`N1-03`), Join Duel clipping (`N1-04`), modal focus traps (`N1-05`), Flow Drop confirmation/CSV blocking (`N1-07`), Lens handoff contradictions (`N1-13`), Resizer/QR narrow-width overflow (`N1-17`), PDF dock scroll cue & Drop mode toggle (`N1-18`), plus 19 dead `text-n1-accent-foreground` tokens.
- **Pass 2** fixed SQL Formatter literal/comment corruption (`N1-01`), PDF intrinsic rotation & orientation + blank-page/overlay rotation math (`N1-06`), Myers sequence-aware Text Diff (`N1-08`), SQLite `total_changes()` delta statistics (`N1-09`), Text Cleaner block/inline/`<br>` boundaries (`N1-10`), Regex capture groups + highlighting (`N1-11`), and offline IANA-aligned HTTP Status Lookup (`N1-12`).
- **Pass 3** resolved privacy/storage disclosure contradictions (`N1-14`), synced Help with live `DUEL_CATEGORIES` and `Open People` host controls (`N1-15`), added Word Counter Speaking Time (`~130 words/min`) and removed the unsupported JSON `repair` claim (`N1-16`), fixed Regex singular `"1 match"`, added provisional HTTP `104` and reclassified `418` as `(Unused)` / `reserved`, added tokenizer-backed SQLite `ROLLBACK` detection, and automated focus-trap tests for Image, OCR, and Media mobile sheets.
- **Pass 4** ran full `@n1/web` and `@n1/api` suites, added SQLite `ROLLBACK`/`COMMIT`/`SAVEPOINT` transaction verification, verified the Word Counter hydrated assertion, and ran a 32-tool + 6-studio + Flow + 19-route × 9-viewport Playwright regression sweep.

Zero new npm dependencies were added across Passes 1–4. Shared First Load JS remained unchanged at `106 kB`.

---

## 2. Original 18 Audit Findings & Current Status

| ID | Summary | Status | Evidence |
| --- | --- | --- | --- |
| N1-01 | SQL Formatter alters strings & comments | **PASS** | Pure lexer/formatter in `sql-formatter.ts`; Vitest + Playwright verified audit reproducers, idempotency, and error guards |
| N1-02 | Studio docks drift after in-app nav | **PASS** | Opacity-only `n1RouteEnter`, removed residual `transform`; verified direct load, Home → Merge PDFs, scroll, Back, Lens → PDF, Image, File |
| N1-03 | Presets popovers clip off-screen | **PASS** | Portal + mobile bottom sheet + clamped desktop popover; 18/18 checks across PDF, OCR, File, Media, Image (`320`–`1024` & `844×390`) |
| N1-04 | Join Duel clipped on small phones | **PASS** | Shrinkable `min-w-0` + vertical stack `< 400px`; 9/9 viewports (`320×640` to `1920×1080`) |
| N1-05 | PDF mobile modal focus trap missing | **PASS** | Shared `useModalFocusTrap.ts`; Tab/Shift+Tab trap, `Escape`, focus return verified on PDF, Image, OCR, and Media sheets |
| N1-06 | PDF rotation & orientation mismatch | **PASS** | Stored `intrinsicRotationDeg`, unrotated viewport for unlocked encrypted PDFs, fixed blank-page & overlay rotation math; `pdf-lib` round-trip + Chromium PDF.js verified (`0/90/180/270`) |
| N1-07 | Flow Drop long filename & CSV blocking | **PASS** | `DROP_ALLOWED_EXTS` disables `Drop N/A` with inline note; `flow-compiled.pdf` confirm dialog verified at `390px`. Long-name `/drop` `stagedHandoffNotice` CSS verified in source; live backend handoff banner `NOT TESTED` |
| N1-08 | Text Diff positional comparison | **PASS** | Shared `computeStructuredLineDiff` using `diff` v9 Myers `diffLines`; verified `1 addition, 0 removals, 3 unchanged` in Vitest & browser |
| N1-09 | SQLite stale `rowsModified` | **PASS** | `total_changes()` delta + `detectRollbackInSql`; verified seed, reseed, `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`, invalid SQL |
| N1-10 | Text Cleaner merges blocks | **PASS** | Boundary-preserving tag stripping + single-pass entity decode + line trim; verified `<p>One</p><p>Two</p>`, `<br>`, inline tags, Unicode, independent toggles |
| N1-11 | Regex Tester missing capture groups | **PASS** | Sync + Worker emit `length` & `captures`; shared `RegexTesterTool` renders numbered/named groups, `(unmatched)` vs `""`, `<mark>` highlight, singular `"1 match"` in both standalone & Dev Studio |
| N1-12 | Incomplete HTTP Status Lookup | **PASS** | 64 offline IANA-aligned entries across `1xx`–`5xx`, including provisional `104`, official `418 (Unused)` / `reserved`, deprecated `102`/`305`/`510`, and empty state |
| N1-13 | Lens contradictory handoff & overflow | **PASS** | Separated wrapping **Open in a Studio** row; removed contradictory empty message; verified at `390×844` |
| N1-14 | Privacy & storage wording contradictions | **PASS** | Scoped recovery banner copy, clarified Recent Drops unencrypted `localStorage` owner tokens, added shared-device notice & API Studio network disclosure |
| N1-15 | Outdated Help documentation | **PASS** | Live `DUEL_CATEGORIES` import from `@n1/shared`; `Open People` host walkthrough; live `TOOLS.length` & `BOARD_TEMPLATES` |
| N1-16 | Word Counter speaking time & JSON repair | **PASS** | Displayed Speaking Time (`~130 wpm`) & Reading Time (`~200 wpm`) with `< 1 min` for short text; removed unsupported JSON `repair` claim |
| N1-17 | Resizer & QR narrow-width overflow | **PASS** | Stacked Resizer fields (`< 420px`) & wrapped QR swatches; verified `390×844` and `320×640` |
| N1-18 | PDF dock cue & Drop toggle wrapping | **PASS** | Opaque dock + gradient chevron scroll cue (`scrollLeft 0 → 175`) + `Files Drop` / `Text Drop` single row at `320px` and `390px` |

---

## 3. All 32 Utilities Verification Matrix

Every slug was read dynamically from `apps/web/src/lib/tools-data.ts` (32 tools). All 32 returned HTTP `200`, rendered a non-empty `<h1>` and body, had 0 page errors, and 0 horizontal overflow at `390×844` in Playwright. Functional depth reflects unit/browser checks run during Passes 1–4.

| # | Slug | Load / 390px | Functional Check | Status |
| ---: | --- | --- | --- | --- |
| 1 | `json-formatter` | PASS | Lossless unit tests + repair claim removed | PASS |
| 2 | `base64` | PASS | Load & overflow verified; unit covered in `phase01` | PARTIALLY VERIFIED |
| 3 | `url-encoder` | PASS | Load & overflow verified; unit covered in `phase01` | PARTIALLY VERIFIED |
| 4 | `uuid-generator` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 5 | `jwt-decoder` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 6 | `regex-tester` | PASS | Groups, named, optional, highlight, `1 match`, invalid | PASS |
| 7 | `hash-generator` | PASS | Load & overflow verified; NIST vectors in unit suite | PASS |
| 8 | `timestamp-converter` | PASS | Epoch/TZ/DST verified in `phase26` | PASS |
| 9 | `sql-formatter` | PASS | Safe lexer, literals/comments, idempotency, error guard | PASS |
| 10 | `cron-parser` | PASS | Leap year/DST verified in `phase01` | PASS |
| 11 | `http-status` | PASS | 64 codes, `1xx`, `104`, `206`, `418`, empty state | PASS |
| 12 | `word-counter` | PASS | Speaking/reading times, `< 1 min`, multilingual (`phase26`) | PASS |
| 13 | `character-counter` | PASS | Graphemes/UTF-16/UTF-8 verified in `phase26` | PASS |
| 14 | `case-converter` | PASS | Multilingual case verified in `phase26` | PASS |
| 15 | `duplicate-lines` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 16 | `text-cleaner` | PASS | Blocks, `<br>`, inline, entities, Unicode, toggles | PASS |
| 17 | `text-diff` | PASS | Myers `diffLines`, leading insert, delete, CRLF, Unicode | PASS |
| 18 | `markdown-formatter` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 19 | `slug-generator` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 20 | `gst-calculator` | PASS | Verified in `phase25-calculators.test.ts` | PASS |
| 21 | `emi-calculator` | PASS | Verified in `phase25-calculators.test.ts` | PASS |
| 22 | `percentage-calculator` | PASS | Verified in `phase25-calculators.test.ts` | PASS |
| 23 | `discount-calculator` | PASS | Verified in `phase25-calculators.test.ts` | PASS |
| 24 | `age-calculator` | PASS | Verified in `phase25-calculators.test.ts` | PASS |
| 25 | `image-converter` | PASS | Real HEIC decode + 500-file batch ZIP in unit suite | PASS |
| 26 | `jpg-to-pdf` | PASS | Verified in `phase01-tools-security.test.ts` | PASS |
| 27 | `image-compressor` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 28 | `image-resizer` | PASS | 390px numeric input layout + load verified | PARTIALLY VERIFIED |
| 29 | `jpg-to-png` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 30 | `qr-code-generator` | PASS | PNG Data URLs (`qr-generator.test.ts`) + 320px swatches | PASS |
| 31 | `webp-converter` | PASS | Load & overflow verified | PARTIALLY VERIFIED |
| 32 | `image-metadata` | PASS | Load & overflow verified | PARTIALLY VERIFIED |

---

## 4. All Six Studios Verification Matrix

| Studio | Route | Status | Evidence & Notes |
| --- | --- | --- | --- |
| Image Studio | `/studio/image` | **PASS** | `phase08-image-studio.test.ts` (10/10), HEIC & batch ZIP (`image-converter.test.ts`), mobile dock pinned & opaque, Presets clamped, modal focus trap verified |
| PDF Studio | `/studio/pdf` | **PASS** | `phase09` (8/8), `phase39` (3/3), `pass2-correctness` (`0/90/180/270` round-trip, metadata strip, blank rotated page), Lens → PDF handoff, dock scroll cue, modal focus trap. External desktop PDF viewer check: `NOT TESTED` |
| OCR Studio | `/studio/ocr` | **PARTIALLY VERIFIED** | Route load, Presets clamped, modal focus trap verified; `phase12-ocr-studio.test.ts` passed. Live Hindi/Telugu multi-page downloadable OCR pack check not re-run in Pass 4 |
| Developer Studio | `/studio/developer` | **PASS** | `phase10` (8/8), `pass4-sqlite-transactions` (`ROLLBACK`/`COMMIT`/`SAVEPOINT`), live SQLite `SELECT` = `0 rows modified` & clears stale table, Regex capture groups match standalone |
| File Studio | `/studio/file` | **PASS** | `phase11` (5/5) + `phase19` (3/3, OWASP 600k PBKDF2 + N1ENC02 AES-256-GCM + wrong passphrase + tamper rejection), fixed `text-n1-accent-fg` contrast, mobile dock pinned, Presets clamped |
| Media Studio | `/studio/media` | **PARTIALLY VERIFIED** | `phase13` (5/5 — WAV, MP3, GIF89a, SRT/WebVTT) + `phase23-media-reliability` (6/6), Presets clamped, modal focus trap verified. Native hardware H.264 MP4 export playback/audio/seek: `NOT TESTED` (no hardware webcam/mic/screen capture invoked) |

---

## 5. Backend & Real-Time Pillars (`@n1/api` Test Suite — Updated in Pass 4.1)

Ran full `pnpm --filter @n1/api exec vitest run --maxWorkers=2`: **21/21 test files passed, 302/302 tests passed**.

- **PASS:** `drop-creation.test.ts` (31/31), `drop-retrieval.test.ts` (23/23), `critical-scenarios.test.ts` (12/12), `phase01-security.test.ts` (6/6), `phase20-functionality-fixes.test.ts` (8/8), `security-hardening.test.ts` (40/40), `database.test.ts` (25/25), `phase08-sec10-board-kick.test.ts` (2/2), `phase16-pair-security.test.ts` (2/2), `phase19-cors-preflight.test.ts` (28/28), and all 11 remaining API suites.
- **Pass 4.1 Root Causes Resolved:**
  1. `tests/critical-scenarios.test.ts:290` & `tests/drop-retrieval.test.ts:553` (**Outdated test expectations, production behavior intact**): `resolveEffectiveDropLimits` sets `maxViews: 1` for `burn_after_reading: true`. `GET /api/drop/:code` consumes that 1 opening and returns a scoped `viewToken` (which the real frontend `/d/[code]` passes via `?token=...` on download). Both outdated tests discarded `viewToken` and sent an untokenized download request, which the API rightly rejected with `410 VIEW_LIMIT_REACHED`. Updated both tests to assert the untokenized download is blocked (`410 VIEW_LIMIT_REACHED`), the authorized download with `viewToken` succeeds (`200`), subsequent requests (even with `viewToken`) return `410 DROP_BURNED`, and disk files are unlinked.
  2. `tests/phase01-security.test.ts:249` (**Insufficient question pool in `duel-question-bank.ts`**): Only 4 distinct `javascript` / `easy` questions existed (`typeof NaN`, `map()`, `===`, `const`), so Phase 20's deduplicating selector honestly returned a shorter 4-question round. Added 1 genuinely distinct, accurate `javascript` / `easy` question (`js-18`: `Array.prototype.includes()` boolean return value) so the `javascript/easy` pool has 5 unique questions and `MATCH_START` delivers all 5 without duplicates.
- **Note:** Several niche category/difficulty pairs (e.g. `aptitude/hard`, `debugging/hard`, `cs-fundamentals/hard`, `logical-reasoning/hard`, `technical-trivia/hard`, `brain-puzzles/hard`) still contain fewer than 5 questions and intentionally trigger Phase 20's shorter-round behavior rather than duplicating questions.
- **Live multi-device browser tests (separate guest Board client, cross-network Pair, live Drop server handoff):** `NOT TESTED` in Pass 4/4.1 local run.

---

## 6. Flow & Cross-Tool Integration

- **PASS:** `phase14-flow-engine.test.ts` (4/4), `phase19-security-rc.test.ts` (all 23 Flow nodes, 7 templates, 7 presets validated), `phase39-pdf-stale-and-flow.test.ts` (3/3).
- **PASS:** Browser Flow **JSON → CSV** (`Drop N/A` disabled with inline explanation), Flow **Images → PDF** (`flow-compiled.pdf` confirm dialog fits `390px`), **Lens → PDF Studio** handoff preserves pinned fixed dock.
- **NOT TESTED end-to-end in Pass 4 browser:** Video Audio Extract flow with real MP4, Scanned Notes OCR → Dev Studio live chain.

---

## 7. Responsive Viewport Results

Automated Playwright Chromium sweep across **19 public routes** (`/`, `/drop`, `/board`, `/duel`, `/tools`, `/workspace`, `/dashboard`, `/inspect`, `/flow`, `/pair`, `/help`, `/privacy`, `/terms`, all 6 `/studio/*` routes):

| Viewport | Overflow Failures | Status |
| --- | ---: | --- |
| `320×640` | 0 / 19 | PASS |
| `360×780` | 0 / 19 | PASS |
| `390×844` | 0 / 19 | PASS |
| `430×932` | 0 / 19 | PASS |
| `768×1024` | 0 / 19 | PASS |
| `844×390` | 0 / 19 | PASS |
| `1024×768` | 0 / 19 | PASS |
| `1366×768` | 0 / 19 | PASS |
| `1920×1080` | 0 / 19 | PASS |

- **Page errors:** `0` | **Console errors:** `0` (ignoring expected `ERR_CONNECTION_REFUSED` when local API isn't started).
- **WebKit engine emulation:** `NOT TESTED` (Chromium only).

---

## 8. Accessibility & Theme Checks

- **PASS:** Modal focus traps (`Tab`/`Shift+Tab` containment, auto-focus inside dialog, `Escape` dismissal) verified in PDF, Image, OCR, and Media Studios at `390×844`.
- **PASS:** `prefers-reduced-motion: reduce` verified on homepage.
- **PASS:** Dark and light theme visual parity spot-checked (`word-counter-390-dark.png`, `duel-1366x768.png`, `pdf-rot90-1366.png`, `help-390.png`, `regex-390.png`).
- **PASS:** Fixed dead `text-n1-accent-foreground` token across 19 lines in File/Developer Studios.
- **NOT TESTED:** Screen-reader (VoiceOver/NVDA) live announcements, 200% browser zoom across every studio, full WCAG 2.1 AA audit.

---

## 9. Performance Observations

- `@n1/web` production build: **60/60 pages**, shared First Load JS **`106 kB`** (unchanged from pre-stabilization baseline).
- Zero new runtime dependencies added; SQL formatter (`sql-formatter.ts`) and HTTP dataset (`http-statuses.ts`) are zero-dependency local modules.
- Note: Running all 37 `@n1/web` Vitest files simultaneously alongside `@n1/api` Vitest caused 4 CPU-contention timeouts (`libheif` WASM decode, two 600k PBKDF2 runs, `gifenc`); all 4 passed cleanly when run with `--maxWorkers=1`.

---

## 10. Newly Discovered Bugs & Notes

- **Pass 4.1 API failures resolved:** All 3 `@n1/api` failures from Pass 4 are resolved (see §5). Note: several non-JS hard/easy Duel pools still have `< 5` questions and legitimately serve shorter deduplicated rounds.
- **Pre-existing lint warnings:** `apps/web/src/lib/duel-client.ts` lines `233:33` and `234:37` (`@typescript-eslint/no-explicit-any`) — intentionally left untouched (safe runtime, out of Pass 4 defect scope).
- **SQLite `ROLLBACK` caveat:** SQLite's `total_changes()` counts row changes even before a subsequent `ROLLBACK`; UI now explicitly detects `ROLLBACK` outside strings/comments and warns that rolled-back writes were not committed.

---

## 11. Files Modified / Added Across Passes 1–4 (`apps/web`)

- **New:** `src/hooks/useModalFocusTrap.ts`, `src/lib/sql-formatter.ts`, `src/lib/http-statuses.ts`, `tests/pass2-correctness.test.ts`, `tests/pass3-consistency.test.ts`, `tests/pass4-sqlite-transactions.test.ts`
- **Modified (source):** `src/app/drop/page.tsx`, `src/app/duel/page.tsx`, `src/app/globals.css`, `src/app/help/page.tsx`, `src/app/privacy/page.tsx`, `src/components/activity/GlobalFlowNotices.tsx`, `src/components/motion/PageTransition.tsx`, `src/components/flow/FlowWorkbench.tsx`, `src/components/flow/StudioPresetsPopover.tsx`, `src/components/inspection/InspectionWorkbench.tsx`, `src/components/pdf-studio/{PdfStageViewer,PdfStudioWorkbench,PdfThumbnailsRail}.tsx`, `src/components/image-studio/ImageStudioWorkbench.tsx`, `src/components/ocr-studio/OcrStudioWorkbench.tsx`, `src/components/media-studio/MediaStudioWorkbench.tsx`, `src/components/file-studio/{FileStudioWorkbench,FileStudioPanels}.tsx`, `src/components/developer-studio/{DeveloperStudioWorkbench,ApiStudioPanel,CodePlaygroundPanel,DataStudioPanel,SqliteStudioPanel,UtilitiesAndVizPanels}.tsx`, `src/components/tools/impl/{DeveloperTools,ImagePdfTools,QrGeneratorTool,RegexTesterTool,TextTools}.tsx`, `src/lib/{regex-runner,text-and-time,tools-data}.ts`, `src/lib/developer-studio/{sqlite-client,types,utilities-engine}.ts`, `src/lib/pdf-studio/{processor,studio-store,types}.ts`
- **Modified (test):** `tests/phase26-timestamps-multilingual.test.ts`
- **Reports/Screenshots:** `docs/N1-Final-Release-Report.md`, `docs/screenshots/n1-stabilization-pass{1,2,3,4}/`

---

## 12. Tests Executed & Exact Results

| Check | Result |
| --- | --- |
| `@n1/web` Vitest (initial parallel + sequential rerun of 4 CPU-heavy files + `pass4-sqlite-transactions`) | **285/285 passed** (38/38 files) |
| `@n1/api` Vitest (Pass 4.1, `--maxWorkers=2`) | **302/302 passed** (21/21 files) |
| `pnpm typecheck` | Passed (5/5 workspace projects) |
| Root `pnpm lint` | Passed (0 errors, 19 pre-existing warnings) |
| `pnpm --filter @n1/web lint` | Passed (0 errors, 2 pre-existing `duel-client.ts` warnings) |
| `pnpm --filter @n1/web build` | Passed (60/60 pages, `106 kB` shared First Load JS) |
| Playwright Pass 1 (`verify-pass1.mjs` + `verify-n107b.mjs`) | 51/52 initial (cold chunk timing); PDF dock, Flow CSV/PDF confirm, Drop long PDF & toggle all verified |
| Playwright Pass 2 (`verify-pass2.mjs`) | **14/14 passed** |
| Playwright Pass 3 (`verify-pass3.mjs`) | **13/14 passed** (1 uppercase selector check re-verified in Pass 4 hydrated check: `SPEAKING=true 130=true READING=true 200=true`) |
| Playwright Pass 4 (`verify-pass4.mjs`) | **32/32 tools, 7/7 studios+Flow, 171/171 viewport overflow checks, 0 page/console errors** |

---

## 13. Unverified Functionality

- Physical **iOS Safari** & **Android Chrome** (keyboard resizing, safe-area chrome, touch momentum, VoiceOver/TalkBack, installed PWA mode).
- External desktop PDF viewer verification (Preview / Acrobat / Chrome PDF viewer) for rotated/annotated exports.
- Native hardware **H.264 MP4** encoding playback/audio/seek.
- Live multi-device **Study Board** guest permissions, **Quiz Duel** two-client rematch, **Pair** cross-network transfer, and live **Drop** API upload/burn-after-reading staging banner from Flow.
- WebKit Playwright engine checks.
- Live Hindi/Telugu downloadable OCR pack round-trip.

---

## 14. Physical-Device Testing Checklist (Pre-Production)

- [ ] iPhone Safari portrait & landscape: Home → Merge PDFs → scroll → Organize sheet → Done → Back (`N1-02`, `N1-05`).
- [ ] iPhone Safari: Presets sheet in PDF, OCR, File, Media, Image (`N1-03`).
- [ ] iPhone SE / narrow Android (`320–360px`): Join Duel 6-char code + soft keyboard (`N1-04`), Drop toggle (`N1-18`), QR colors (`N1-17`).
- [ ] Two real devices: Study Board host/guest promote/remove/view-only/reconnect, and Pair QR file transfer.
- [ ] Open exported rotated (`90°`/`180°`/`270°`) + annotated PDF in Apple Preview or Adobe Acrobat.
- [ ] Native MP4 export & playback on Windows Chrome (8 GB RAM check).

---

## 15. Phase 41 & Phase 42 — Study Board Live Voice Chat Verification

### Phase 41 Features & Architecture
- **Audio-only P2P WebRTC mesh** (max `5` simultaneous voice participants per room; max `4` remote PCs per browser; `10` unique links across a full room). No audio traverses Node.js WebSockets, and no audio/SDP/ICE/streams are recorded or stored.
- **Signaling** reuses `/ws/board` with dedicated rate limiting (`45` signals/sec), strict Zod validation, atomic 5-slot enforcement, idempotent duplicate joins, and strict same-room peer relay.
- **Client engine** (`apps/web/src/lib/board-voice/voice-manager.ts`) lazy-loads via dynamic `import()` and provides Listen-only (`recvonly`, no mic prompt), mic device selector, `echoCancellation`/`noiseSuppression`/`autoGainControl`, Push-to-Talk (`Alt+V` desktop / mobile hold-to-speak), speaking rings (`160 ms` `AnalyserNode` polling), individual volume sliders (`0–100%`), host mute/mute-all/restrict/restore/remove/disable-room, autoplay unlock, and bounded ICE restarts (max `3`).

### Phase 42 & Pre-Commit Fixes Applied
1. **JSEP Unified Plan single-transceiver negotiation (`voice-manager.ts`):** Only the deterministic initiator (`!entry.polite`) eagerly creates the single audio transceiver in `createPeer()`. The polite answerer reuses the exact audio transceiver created by `setRemoteDescription(offer)` (setting `sendrecv` + `replaceTrack(localTrack)` if a mic is active, otherwise `recvonly` + `replaceTrack(null)`). `acquireMicrophone()` / `releaseLocalMicrophone()` reuse the existing audio transceiver (`direction` + `replaceTrack()`), set `track.enabled = false` before `stop()`, and `closePeer()` clears `remoteSource`, `remoteAnalyser`, and `remoteStream`.
2. **Multi-peer initial offer glare & early-signal buffering (`voice-manager.ts`):** Added `pendingSignals` queue for signals arriving right before `VOICE_STATE` creates the `PeerEntry`, plus deterministic initial offer initiation (`!entry.initialNegotiationDone && entry.polite` defers to the impolite peer).
3. **HEIC test timeout headroom (`apps/web/tests/image-converter.test.ts:361`):** Verified `IMG_1001.HEIC` decoded cleanly solo (`13,875ms` vs `15,000ms` inline limit — pure CPU/WASM runtime headroom, zero decoding defect). Adjusted only that test's timeout to `45000ms`; all assertions untouched.
4. **TypeScript cleanup (`apps/api/tests/phase41-board-voice.test.ts`):** Replaced all 9 `any` usages with strict local interfaces (`VoiceParticipantSnapshot`, `BoardWsMessage`). Zero ESLint errors or warnings across all Phase 41/42 files.
5. **Expanded TURN unit test (`apps/web/tests/phase41-board-voice.test.ts`):** Verified `buildVoiceIceConfig({ dynamicTurnServers })` accepts short-lived ephemeral `turns:` credentials.

### Final Pre-Commit Five-Person Mesh & Chat Evidence (Isolated Chromium Contexts, Synthetic Audio)

| Role | `peerCount` | `connectedPeers` | `maxTransceiversPerPeer` | `audioElements` | `micCalls` | `totalInboundBytes` | `totalOutboundBytes` | `totalSamplesReceived` | `totalAudioEnergy` | `maxAudioLevel` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Host | 4 | **4/4** | **1** | 4 | 1 | 39,652 | 70,049 | 904,320 | **1.400616** | 0.0156 |
| Guest 1 | 4 | **4/4** | **1** | 4 | 1 | 39,498 | 68,750 | 904,320 | **1.400421** | 0.25 |
| Guest 2 | 4 | **4/4** | **1** | 4 | 1 | 45,578 | 42,159 | 883,200 | **3.001606** | 0.0625 |
| Guest 3 | 4 | **4/4** | **1** | 4 | 1 | 44,148 | 40,864 | 851,520 | **2.978175** | 0.25 |
| Listen-only | 4 | **4/4** | **1** | 4 | **0** | 53,016 | **0** | 1,078,560 | **2.693026** | 0.0625 |

- **Pre-join microphone privacy:** `preJoinMicCalls = [0, 0, 0, 0, 0, 0]` (zero `getUserMedia` calls before joining).
- **Repeated Listen-only ↔ Microphone switching:** `Listen-only → Mic → Listen-only → Mic` kept `transceiverCounts: [1, 1, 1, 1]` (`allSingleTransceiver: true`), `audioElements: 4`, first track stopped (`readyState: "ended", enabled: false`), second track muted by default (`readyState: "live", enabled: false`).
- **6th participant rejection:** `{ text: "Voice full (5/5)", disabled: true }`; rejected 6th user still drew on Board (`ELEMENT_SYNC` verified in API test).
- **Host restriction & receiver-side suppression:** Host restricting a speaking guest disabled the guest's mic track (`enabled: false`), displayed `"Speaking is currently restricted"`, and muted receiver `<audio>` elements (`[true, true, true, true]`). Restoring permission keeps `muted: true`.
- **Drawing & Chat during active voice:** Drawing kept voice live (`"Voice chat: 5/5 connected (unmuted)"`). Condition-based bidirectional chat checks passed **`3/3`** (`host->g1 #1: true`, `g1->host #1: true`, `host->g1 #2: true`) — confirming Phase 42 Run 2's `false` was a 600ms sleep timing artifact, not message loss.
- **Departure, replacement & cleanup:** Leaving voice stopped tracks (`readyState: "ended", enabled: false`), closed `AudioContext` (`"closed"`), removed all `<audio>` elements (`0` remaining), and allowed the 6th user to claim the freed slot.
- **Responsive & WebKit:** **8/8 Chromium viewports** (`320×640`, `360×780`, `390×844`, `430×932`, `768×1024`, `844×390`, `1366×768`, `1920×1080`) **0 overflow**, **0 console/page errors**. **Playwright WebKit** emulation verified at `390×844` and `1366×768` (**0 overflow, 0 errors**).
- **Screenshots:** `docs/screenshots/phase41-voice/` (`voice-desktop-light.png`, `voice-mobile-light.png`, `voice-desktop-dark.png`) and `docs/screenshots/phase42-release/` (`voice-5person-desktop.png`, `voice-landscape-844x390.png`, `voice-webkit-390x844.png`).

### Quiz Duel Question Pool Audit (Phase 42)
- Verified `apps/web/src/components/duel/DuelLobby.tsx` already displays an explicit `"Shortened round: X of Y requested unique ... questions available without repeats"` status banner whenever `room.questionCount < room.requestedQuestionCount`.
- Total questions matched: **87** across 30 category/difficulty combinations. **23 combinations have `< 5` questions** (only `python/easy`, `python/medium`, `java/easy`, `java/medium`, `javascript/easy`, `javascript/medium`, and `sql/hard` have `>= 5`). Left unexpanded in Phase 42 per scope rules; consider expanding in a future content pass.

### Final Pre-Commit Quality Gates Matrix

| Gate | Status | Result |
| --- | --- | --- |
| `@n1/api` Vitest (`--maxWorkers=2`) | **PASS** | **22/22 files, 304/304 tests passed** (`242.34s`) |
| `@n1/web` Vitest (`--maxWorkers=1`) | **PASS** | **39/39 files, 289/289 tests passed** (`91.39s`, including `image-converter.test.ts` 13/13 & `phase11-file-studio.test.ts` 5/5) |
| `pnpm typecheck` | **PASS** | 5/5 packages (`shared`, `config`, `validation`, `api`, `web`) |
| Root `pnpm lint` | **PASS** | 0 errors, 19 pre-existing warnings (**0 new warnings**) |
| `pnpm --filter @n1/web lint` | **PASS** | 0 errors, 2 pre-existing `duel-client.ts` warnings |
| `pnpm --filter @n1/api build` | **PASS** | Clean `tsc` emit (no API source changes since Phase 42 build) |
| `pnpm --filter @n1/web build` | **PASS** | 60/60 routes, `106 kB` shared First Load JS, `/board/[code]` `38.1 kB` / `189 kB` |
| 5-person WebRTC mesh (Chromium synthetic) | **PASS** | 4/4 connected peers on all 5 users (`10/10` links), **strictly `1` transceiver per peer**, `totalAudioEnergy` `1.40`–`3.00` |
| Repeated Listen-only ↔ Mic switching | **PASS** | `[1, 1, 1, 1]` transceivers, `4` audio elements, clean track replacement |
| Bidirectional chat during active voice | **PASS** | `3/3` condition-based checks delivered (`host->g1 #1`, `g1->host #1`, `host->g1 #2`) |
| WebKit emulation (`390×844`, `1366×768`) | **PASS** | 0 overflow, 0 errors |
| Multi-tab same participant / ICE restart under real packet drop / TURN relay connectivity | **NOT TESTED** | Local unit config tested (`buildVoiceIceConfig`); live relay untested |
| Physical iOS Safari / Android Chrome voice & acoustics | **NOT TESTED** | Emulation is not physical device verification |

### Preview Infrastructure & Free-Tier Deployment Implications
- `render.yaml` declares **only one** free-tier backend web service (`n1-backend-api`, plan: `free`, region: `oregon`, `STORAGE_DRIVER: local`, ephemeral container disk). **No separate backend preview/staging service exists.**
- `vercel.json` builds `@n1/web` (`pnpm build:web`, auto-generating Vercel Preview URLs on `n1-v2-refinement`), which falls back to `https://n1-api.onrender.com` unless `NEXT_PUBLIC_API_URL` is overridden.
- **Implication:** Until `@n1/api` is updated on Render (or a separate free-tier staging Render service is configured with its own `MONGODB_URI`), Vercel Preview will hit the existing production API and will **not** support the new `/ws/board` voice signaling messages. Free-tier Render also spins down after inactivity (cold starts on first Drop/Board/Duel request) and wipes local container disk on restart/redeploy.

### Deployment Environment Variables, Order & Rollback

**Required / Optional Env Vars:**
- **API (`apps/api` on Render):** `NODE_ENV`, `PORT`, `CLIENT_URL`, `API_URL`, `TRUST_PROXY`, `MONGODB_URI`, `STORAGE_DRIVER`, `LOCAL_STORAGE_PATH`, `MAX_FILE_SIZE_BYTES`, `MAX_TOTAL_DROP_SIZE_BYTES`, `MAX_FILES_PER_DROP`, `MAX_TEXT_CHARACTERS`, `JWT_SECRET`, `PASSWORD_PEPPER`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `CLEANUP_INTERVAL_SECONDS`, `TOMBSTONE_RETENTION_SECONDS`.
- **Web (`apps/web` on Vercel):** `NEXT_PUBLIC_API_URL`, optional `NEXT_PUBLIC_VOICE_STUN_URLS`, optional `NEXT_PUBLIC_VOICE_TURN_URLS` (never place long-lived TURN secrets in `NEXT_PUBLIC_*`).

**Recommended Deployment Order:**
1. Deploy `@n1/api` (Render) from `n1-v2-refinement` preview/staging first so `/ws/board` voice signaling is live before clients send voice messages.
2. Deploy `@n1/web` (Vercel Preview) targeting the staging API URL.
3. Run post-deployment smoke tests (Drop 1-view burn, Duel match + shorter-round notice, SQL Formatter reproducer, PDF rotation export, 2-device Study Board Voice).
4. Promote to `main` only after physical-device verification passes.

**Rollback Procedure:**
- Revert Vercel deployment to previous production commit (`4953841` or last known-good SHA) via Vercel Deployments → Instant Rollback.
- Revert Render service to the previous deploy commit via Render Events → Rollback.
- No destructive MongoDB schema migrations were introduced (all new voice state is ephemeral in-memory).

### Recommended Commit Scope (Local Review Only — Not Staged)
- **Include:** `README.md`, `docs/N1-Final-Release-Report.md`, `docs/VOICE_TURN_SETUP.md`, `packages/shared/src/types/board.ts`, `packages/validation/src/board.schema.ts`, all modified/new source & test files under `apps/api/` and `apps/web/`.
- **Exclude from production commit:** `docs/N1-Antigravity/` (design reference archive), `docs/screenshots/n1-v2-phase*` (overwritten historical captures unless intentionally refreshing), and temporary scratch scripts outside the repo.

### Remaining Known Defects & Limitations
- Live cross-network / corporate firewall / symmetric-NAT voice connections require an optional TURN relay ([docs/VOICE_TURN_SETUP.md](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/VOICE_TURN_SETUP.md)).
- On `844×390` short landscape, an open Voice drawer overlaps the right portion of the centered top drawing toolbar until dismissed (zero horizontal overflow).
- 23/30 Quiz Duel category/difficulty pools contain `< 5` questions (transparently served as shortened rounds via `DuelLobby.tsx`).
- `apps/api/tests/phase08-sec10-board-kick.test.ts` and `apps/api/tests/phase41-board-voice.test.ts` can log an asynchronous post-teardown `MongoClientClosedError` / `MongoNotConnectedError` background flush warning on exit (all assertions pass).
- No separate Render staging/preview backend service exists in `render.yaml`.
- Physical-device iOS/Android acoustics, cross-network TURN relays, and native hardware H.264 MP4 encoding remain untested.

### Pre-Deployment & Post-Deployment Checks

**Pre-deployment:**
1. Review `git status` and commit only intended Pass 1–4.1 + Phase 41–42 files (keep `docs/N1-Antigravity/` excluded).
2. Push to `n1-v2-refinement` and verify Vercel Preview before merging to `main`.

**Post-deployment:**
1. Confirm live Vercel Preview & Render API health endpoints respond `200`.
2. Smoke-test Drop single-opening view limit, Duel match, SQL Formatter reproducer, PDF rotation import/export, Word Counter Speaking Time, and Study Board Live Voice on two physical devices.
3. Run the physical-device checklist in §14 above.
