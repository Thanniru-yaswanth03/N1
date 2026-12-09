# N1 System Architecture (File-Verified Baseline — Phase 00)

> Every path, version, endpoint, model, and protocol listed below was verified directly against source files in branch `n1-v2` (`d559746`).

---

## 1. High-Level Topology & Workspace Dependencies

```mermaid
flowchart LR
  User["Browser (Next.js 15.5 / React 19 / Workers)"] -->|HTTPS SSR/SSG & Static| Vercel["Vercel Hosting (@n1/web)"]
  User -->|REST JSON & Multipart XHR| RenderAPI["Render Node.js (@n1/api - Express 4.22.3)"]
  User -->|WSS /ws/board & /ws/duel| RenderAPI
  User -.->|100% Local Web Workers / OPFS / Canvas| LocalTools["32 Browser Tools (Zero Upload)"]
  RenderAPI -->|Mongoose 9.10.2| Mongo["MongoDB (n1_drop)"]
  RenderAPI -->|Local fs streams| Disk["storage/drops/YYYY-MM"]
```

```mermaid
graph TD
  Config["@n1/config (theme.ts, server.ts)"] --> Shared["@n1/shared (constants, types, business-logic)"]
  Shared --> Validation["@n1/validation (Zod 3.25 schemas)"]
  Config --> Api["@n1/api (Express + ws + Mongoose)"]
  Shared --> Api
  Validation --> Api
  Config --> Web["@n1/web (Next.js App Router)"]
  Shared --> Web
  Validation --> Web
```

---

## 2. Package & Dependency Census (`pnpm ls --depth 0 -r`)

| Package | Runtime Dependencies | Key Versions |
|---|---|---|
| Root (`n1-monorepo`) | Dev tooling only | `typescript 5.9.3`, `eslint 8.57.1`, `prettier 3.9.9`, `@playwright/test 1.63.0`, `pnpm 10.13.1` |
| `@n1/shared` | None (pure TS) | Types (`Drop`, `Board`, `Duel`, `Admin`), `13` allowed extensions, `9` board templates, `10` duel categories, `calculateDuelReward` |
| `@n1/config` | `@n1/shared` | `SERVER_DEFAULTS`, `THEME_COLORS`, `THEME_FONTS` |
| `@n1/validation` | `@n1/shared`, `zod 3.25.76` | Zod request & WebSocket message schemas; `vitest 3.2.7` |
| `@n1/api` | `@n1/{config,shared,validation}`, `express 4.22.3`, `ws 8.22.0`, `mongoose 9.10.2`, `multer 2.4.0`, `archiver 8.0.0`, `bcryptjs 3.0.3`, `helmet 8.3.0`, `cors 2.8.6`, `express-rate-limit 8.7.0`, `dotenv 16.6.1` | `tsx 4.23.15`, `supertest 7.3.0`, `vitest 3.2.7` |
| `@n1/web` | `@n1/{config,shared,validation}`, `next 15.5.26`, `react 19.3.0`, `react-dom 19.3.0`, `heic-to 1.6.7`, `fflate 0.8.4`, `exifr 7.1.3`, `utif2 4.1.0`, `qrcode 1.5.4` | `tailwindcss 3.4.19`, `vitest 5.0.2`. **0 WebGL/3D/animation packages installed.** |

---

## 3. Frontend Route & Component Inventory (`apps/web/src/app/`)

| Route | Render Type (`next build`) | First Load JS | Purpose & Primary Modules |
|---|---|---|---|
| `/` | Static (`○`) | `133 kB` | Portal home, quick Drop code form, `FirstUseGuide`, 4 pillar summary cards |
| `/drop` | Static (`○`) | `132 kB` | File/Text upload UI (`XMLHttpRequest` progress, expiry presets, password, burn/view limits) |
| `/drop/success/[code]` | Dynamic (`ƒ`) | `140 kB` | Share URL, 6-char code, QR (`qrcode`), cryptographic owner deletion trigger, `ShareSheet` |
| `/d/[code]` | Dynamic (`ƒ`) | `136 kB` | Recipient unlock (`x-unlock-token`), text/inline viewer, single download, streaming ZIP |
| `/board` | Static (`○`) | `119 kB` | Study Board lobby & 9 preset template starter selector |
| `/board/[code]` | Dynamic (`ƒ`) | `160 kB` | Collaborative HTML5 Canvas (`BoardCanvas`), `BoardHeader`, `BoardToolbar`, `BoardChatDrawer`, `ParticipantsModal`, `ShareModal` |
| `/duel` | Static (`○`) | `118 kB` | Quably Duel category/difficulty setup, live matchmaking queue, private code join |
| `/duel/[code]` | Dynamic (`ƒ`) | `132 kB` | 1v1 real-time battle (`DuelLobby`, `DuelArena`, `DuelResults`) over `/ws/duel` |
| `/tools` | Static (`○`) | `118 kB` | Searchable directory of **32** client-side utilities (`TOOLS`), favorites & recents in `localStorage` |
| `/tools/[slug]` | SSG (`●` × 32) | `149 kB` | Lazy-routed tool runners (`DeveloperTools`, `TextTools`, `CalculatorTools`, `ImagePdfTools`, dynamic `ImageConverterTool`) |
| `/admin/login` & `/admin` | Static (`○`) | `127 / 133 kB` | `sessionStorage` bearer token login, drop moderation, abuse queue, IP-hash blocklist, telemetry, audit logs |
| `/design-system`, `/help`, `/privacy`, `/terms` | Static (`○`) | `124–131 kB` | Token showcase, docs/FAQ, privacy architecture, terms |
| `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml` | Static (`○`) | `103 kB` | PWA & crawler metadata (excludes ephemeral `/d/*`, `/board/*`, `/duel/*`, `/admin/*`) |

---

## 4. Client-Side Toolbox Census (`32` Verified Tools in `apps/web/src/lib/tools-data.ts`)

Note: Documentation previously claimed `31` tools (including a stale `"31 Client Tools"` label in `packages/shared/src/constants/board-templates.ts:703`); the actual codebase contains **`32`** tools across 4 categories:
- **Developer Tools (`11`):** `json-formatter`, `base64`, `url-encoder`, `jwt-debugger`, `uuid-generator`, `hash-generator`, `qr-code-generator`, `regex-tester`, `html-entity`, `timestamp-converter`, `cron-expression`.
- **Text Utilities (`8`):** `word-counter`, `text-case-converter`, `diff-checker`, `markdown-formatter`, `lorem-ipsum`, `slug-generator`, `line-sorter`, `string-escaper`.
- **Calculators (`5`):** `percentage-calculator`, `unit-converter`, `gst-calculator`, `aspect-ratio`, `age-calculator`.
- **Image & PDF (`8`):** `image-converter` *(Universal Batch HEIC/AAE/WebP/BMP/AVIF Worker Studio)*, `image-compressor`, `image-resizer`, `jpg-to-png`, `svg-to-png`, `jpg-to-pdf`, `color-converter`, `image-metadata`.

### Universal Batch Image Converter Engine (`apps/web/src/lib/image-converter/`)
17 modular TS files implementing:
- Magic-byte binary detection (`format-detector.ts`), decompression bombs limits (`validation.ts`), capability probe (`capabilities.ts`).
- Apple AAE XML & `bplist00` parsing (`aae-parser.ts`), directory-prioritized case-insensitive matcher (`aae-matcher.ts`), opt-in experimental renderer (`aae-renderer.ts`).
- Web Worker pool (`worker-pool.ts`, `image-converter.worker.ts`) offloading transforms while delegating HEIC decode via `REQUEST_HEIC_BITMAP` RPC to a single lazy main-thread `heic-to/csp` instance (`decoder.ts`), `utif2` TIFF decoding, 24/32-bit `bmp-encoder.ts`, TIFF EXIF normalization & GPS wipe (`metadata.ts`).
- Session OPFS disk cache fallback (`memory-manager.ts`), virtualized Queue UI (`QueueList.tsx`), and streaming/split `fflate.Zip` + `showDirectoryPicker` export (`download-manager.ts`).

---

## 5. Backend REST API, Database & WebSocket Infrastructure (`apps/api`)

### REST API Mounts (`/api` and `/api/v1`)
- **Health (`health.router.ts`):** `GET /health`, `GET /metrics` *(currently unauthenticated)*.
- **Drop (`drop.router.ts`):** `POST /drop` (Multer staging up to 10 × 50MB before service 200MB check), `GET /drop/:code`, `GET /drop/:code/meta`, `POST /drop/:code/unlock`, `GET /drop/:code/download/:fileId`, `GET /drop/:code/download-zip` (`/download-all`), `DELETE /drop/:code`, `POST /drop/:code/report`.
- **Board (`board.router.ts`):** `POST /board/rooms`, `GET /board/rooms/:code`, `POST /board/rooms/:code/claim-host`, `PUT /board/rooms/:code/elements`, `POST /board/rooms/:code/clear`.
- **Duel (`duel.router.ts`):** `POST /duel/rooms`, `GET /duel/rooms/:code`, `POST /duel/rooms/:code/join`.
- **Admin (`admin.router.ts`):** `POST /admin/auth/login`, `GET /admin/auth/me`, `POST /admin/auth/logout`, `GET|DELETE /admin/drops*`, `GET|PATCH /admin/reports*`, `GET|POST|DELETE /admin/blocked-sources*`, `GET /admin/system/{health,storage,stats}`, `GET /admin/audit-logs`.

### MongoDB Models (`apps/api/src/models/`)
7 Mongoose collections: `Drop`, `DropFile`, `BoardRoomModel`, `DuelRoom`, `AbuseReport`, `AuditLog`, `BlockedSource`. Background `ExpirationService` runs every `CLEANUP_INTERVAL_SECONDS` (`60s` default) to purge expired local files and DB documents.

### WebSocket Servers (`apps/api/src/websocket/`)
- **`/ws/board` (`board.socket.ts`):** Single-process in-memory room registry + 2s debounced Mongo persistence on `ELEMENTS_UPDATE`. Supports `19` Zod-validated client messages (`CLAIM_HOST` is implemented in TS/switch but omitted from Zod!) and `22` server events. Heartbeat: 30s server ping, 18s client ping.
- **`/ws/duel` (`duel.socket.ts`):** Single-process in-memory `activeRooms` + category matchmaking queues (`53` banked questions in `duel-question-bank.ts`). `6` client messages, `15` server events. Authoritative 60s server countdown.

---

## 6. Deployment & State Management Summary

- **Frontend State:** Pure React hooks + `localStorage` (`n1-theme`, `n1_client_recent_drops_v1`, `n1_board_client_id`, `n1_board_host_tokens`, tool favorites/recents) + `sessionStorage` (`n1_admin_token`) + OPFS session cache (`ImageConverterTool`). Zero Redux/Zustand overhead.
- **Deployment Blueprints:**
  - `vercel.json`: runs `pnpm build:web` -> `apps/web/.next`. Production `main` serves `https://n1-pi-eight.vercel.app`; development branch `n1-v2` builds isolated preview deployments without altering production.
  - `render.yaml`: free-tier Node service running `pnpm install && pnpm build:api` -> `pnpm start:api` (`PORT=10000`, `STORAGE_DRIVER=local`). Note: Render uses ephemeral container disk—restarts wipe `./storage/drops` until `S3StorageService` is implemented.
