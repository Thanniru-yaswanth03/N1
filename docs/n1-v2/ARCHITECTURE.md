# N1 System Architecture (Updated Through Phase 19 Release Candidate)

> Verified directly against source files on branch `n1-v2` (Phases 00–19 complete). Replaces historical Phase 10 snapshots. See [PHASE_19_REPORT.md](./PHASE_19_REPORT.md), [FLOW_ARCHITECTURE.md](./FLOW_ARCHITECTURE.md), and [SECURITY_AUDIT_FINAL.md](./SECURITY_AUDIT_FINAL.md).

---

## 1. High-Level Topology & Workspace Dependencies

```mermaid
flowchart LR
  User["Browser (Next.js 15.5.31 / React 19 / Workers / SW)"] -->|HTTPS App Shell & Static| Vercel["Vercel Hosting (@n1/web)"]
  User -->|REST API & Multipart XHR| RenderAPI["Render Node.js (@n1/api - Express 4 / Node 22)"]
  User -->|WSS /ws/board, /ws/duel, /ws/pair| RenderAPI
  User -.->|100% Local Workers / OPFS / IDB / WebCrypto| LocalTools["6 Studios + N1 Flow + 32 Tools (Zero Upload)"]
  RenderAPI -->|Mongoose 9.12| Mongo["MongoDB (n1_drop)"]
  RenderAPI -->|Local fs streams| Disk["storage/drops/YYYY-MM"]
```

```mermaid
graph TD
  Config["@n1/config (theme tokens, server defaults)"] --> Shared["@n1/shared (types, constants, validation logic)"]
  Shared --> Validation["@n1/validation (Zod request & WS schemas)"]
  Config --> Api["@n1/api (Express + ws + Mongoose + Pair/Board/Duel)"]
  Shared --> Api
  Validation --> Api
  Config --> Web["@n1/web (Next.js 15 App Router + PWA + 6 Studios + Flow)"]
  Shared --> Web
  Validation --> Web
```

---

## 2. Updated Runtime Dependency Summary

| Package | Key Runtime Libraries & Status |
|---|---|
| `@n1/shared` | Pure TypeScript types, `13` allowed Drop extensions, `9` Board presets, `10` Duel tracks, score logic |
| `@n1/config` | Design tokens (`Precision Obsidian` Dark & `Warm Mineral Paper` Light), `SERVER_DEFAULTS` |
| `@n1/validation` | Zod request, Drop, Board, Duel & Pair schemas |
| `@n1/api` | Express `4`, Mongoose `^9.12.2`, `ws@^8.23.0`, `multer@^2.5.0`, `archiver`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| `@n1/web` | Next.js `15.5.31`, React `19`, lazy Three/`@react-three/fiber`, `motion`, `@xyflow/react`, `pdfjs-dist@4.10.38` (`/workers/pdf.worker.min.mjs`), `pdf-lib`, `sql.js@1.17.0` (`/workers/worker.sql-wasm.js`), `tesseract.js@7.0.0` (`/workers/tesseract/`), `heic-to`, `mp4-muxer`, `webm-muxer`, `gifenc`, `@breezystack/lamejs`, `fflate`, `dompurify`, `marked`, `js-yaml`, `smol-toml`, `qrcode` |

---

## 3. Complete Route & Service Map (`60` Next.js Routes, `106 kB` Shared First Load JS)

- **Portal & Discovery:** `/`, `/dashboard`, `/workspace`, `/design-system`, `/help`, `/privacy`, `/terms`
- **Network Pillars:** `/drop`, `/drop/success/[code]`, `/d/[code]`, `/board`, `/board/[code]`, `/duel`, `/duel/[code]`, `/pair`, `/admin`, `/admin/login`
- **Tools (`32` SSG utilities) & Studios (`6` lazy studios + Flow + Lens):** `/tools`, `/tools/[slug]`, `/studio/image`, `/studio/pdf`, `/studio/developer`, `/studio/file`, `/studio/ocr`, `/studio/media`, `/flow`, `/inspect`
- **PWA Assets:** `/manifest.webmanifest`, `/icon-192.png`, `/icon-512.png`, `/sw.js` (`2026-12-17-v1`)

---

## 4. Backend REST & WebSocket Endpoints (`apps/api`)

- **REST (`/api` & `/api/v1`):** `/health`, `/metrics` *(admin-auth guarded)*, `/drop*`, `/board*`, `/duel*`, `/pair*` *(QR pairing session creation/redemption/confirm/revoke)*, `/admin*` *(`POST /admin/auth/logout` enforces `SEC-09` server-side token revocation)*.
- **WebSockets:** `/ws/board`, `/ws/duel`, `/ws/pair` *(token-authenticated WebRTC `SDP_OFFER`/`SDP_ANSWER`/`ICE_CANDIDATE` signaling relay gated by dual-device confirmation)*.
