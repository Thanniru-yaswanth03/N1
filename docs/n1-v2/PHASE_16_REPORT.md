# N1 2.0 Phase 16 Completion Report — Cross-Pillar Integration & QR Device Pairing

**Branch:** `n1-v2` (from Phase 15 checkpoint `f11311adec2085cf8fdb74fe1f52ebbb113494dd`; `main` untouched at `d559746`)  
**Route:** `/pair` (`1.43 kB` route chunk, `107 kB` First Load JS; `105 kB` shared chunk across `60 / 60` routes)

## 1. Delivered Scope
- **Cross-Pillar Handoffs (`handoff-store.ts`, `cross-pillar.ts`, `board-image.ts`):**
  - Added `DROP_CREATE_TARGET`, `BOARD_TARGET`, and `PAIR_TARGET` to `N1HandoffStore` with limit/extension/permission checks (`MAX_FILES <= 10`, `<= 50 MB`, allowlist).
  - Wired Studio/Flow/Clipboard outputs to `/drop` staging (no auto-uploads until explicit submission), authorized `/d/[code]` received files to compatible Studios/Lens/`/pair` (caching single `burnAfterReading` reads in RAM so burn drops are never consumed twice), Board PNG exports (`renderBoardToPngBlob`) to Image Studio / PDF Studio / Drop, studio PNG/JPEG/WebP images (`type: 'image'`, `<= 650 KB` bounded data URL) to Study Board with strict `canEdit`/`allowParticipantEditing` checks (`createBoardRoomSchema` + `board-room.service.ts` fixed to persist `allowParticipantEditing`), and completed Duel question reviews (`DuelResults.tsx`, never live rounds) as sticky notes onto Study Board.
- **Secure QR Device Pairing (`/pair`, `pair-session.service.ts`, `pair.router.ts`, `pair.socket.ts`):**
  - Generates short-lived `6`-char unambiguous codes, single-use 16-byte SHA-256-hashed QR nonces (`TTL 60–300s`), and 32-byte `hostToken`/`guestToken` session credentials (`x-pair-token` CORS allowed). Enforces single-use redemption (`409` on replay), `410` on expiry, `5`-attempt brute-force lockout, mutual two-device confirmation before `/ws/pair` relays WebRTC `SDP_OFFER`/`SDP_ANSWER`/`ICE_CANDIDATE`, and instant revocation (`4004`).
- **WebRTC P2P + Explicit Drop Fallback (`webrtc-transfer.ts`, `QrCameraScanner.tsx`):**
  - Lazy-loaded `qrcode` + `QrCameraScanner` (`BarcodeDetector` + guaranteed `track.stop()` cleanup + manual 6-char code fallback).
  - Direct `RTCDataChannel` chunked (`32 KB`) transfer with ordered sequence validation, backpressure (`256 KB` HWM), Web Crypto SHA-256 integrity verification, cancel, revoke, and an `8s` ICE fallback watchdog offering explicit **Server-Mediated N1 Drop** without paid TURN servers or disguising server transfers as P2P.
  - Integrated `/pair` across `AppSidebar.tsx`, `DashboardShell.tsx`, and `CommandRegistry` (`pair.open`).

## 2. Verification Summary (Observed Post-Final-Edit Results)
| Check | Result | Observed Details |
|---|---|---|
| `pnpm --filter @n1/api exec vitest run tests/phase16-pair-security.test.ts` | **2 / 2 passed** (`155ms`) | Verified short-lived creds, `401`/`403` auth probes, `409` single-use replay block, `410` expiry, `5`-failure brute-force revoke, `/ws/pair` pre-confirm `SDP_OFFER` rejection, mutual confirm relay, and `SESSION_REVOKED` close |
| `pnpm --filter @n1/web exec vitest run tests/phase16-cross-pillar.test.ts` | **4 / 4 passed** (`15ms`) | Verified QR URL/code parser, Drop file count/extension validation, Duel-to-Board sticky formatting + `targetRoomCode` metadata, and Web Crypto SHA-256 digest |
| `pnpm typecheck`, `pnpm lint`, `pnpm --filter @n1/web lint` | **PASSED (`0` errors)** | All 5 workspace packages clean |
| `pnpm build` | **PASSED (`60 / 60` routes)** | `/pair` `1.43 kB` / `107 kB` First Load JS; `105 kB` shared |
| `pnpm exec playwright test tests/e2e/phase16-cross-pillar-pair.spec.ts --project=chromium` | **2 / 2 passed (`19.3s`)** | Verified two isolated contexts completing QR pairing, mutual consent, WebRTC P2P text + PNG SHA-256 transfer -> N1 Lens, replay (`409`) & unauth (`401`) rejections, Revoke, Image Studio -> Burn Drop -> single-burn Image Studio consume (`410` after), locked Board permission denial (`allowParticipantEditing: false`), Host Board image insertion, and `390×844` mobile `/pair` `0` overflow |

- **Screenshots (`docs/screenshots/n1-v2-phase16/`):** `pair-desktop.png`, `pair-mobile.png` (visually inspected).
- **Transfer & Verification Limitations:** `RTCPeerConnection` uses host ICE candidates (`iceServers: []`, zero paid TURN) so peers behind separate strict NATs require clicking the explicit Server-Mediated Drop fallback; physical smartphone camera lens scanning & multi-device cellular/Wi-Fi NAT traversal remain unverified in headless Chromium (`BarcodeDetector` availability varies outside Chromium); full 107+ cross-phase E2E regression sweep and `SEC-09` admin JWT revocation table remain tracked for **Phase 19** (`SEC-08`/`SEC-09` audit).
