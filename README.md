# N1 2.0 — Anonymous Temporary Sharing, Real-Time Studios & Browser-Local Suite

**Zero Accounts. Zero Tracking. Local-First Processing. Free-Tier Deployable.**

N1 is an anonymous privacy instrument and browser-local creative/developer workbench uniting four ephemeral network & utility pillars (**Drop**, **Study Board**, **Quably Duel**, **32 Developer Tools**), **six full processing studios** (**Image**, **PDF**, **Developer**, **File**, **Local OCR**, **Audio & Video**), the **N1 Flow** DAG visual automation engine, **QR Device Pairing**, an **installable offline PWA**, opt-in **Session Recovery**, and a transparent **Privacy Center**.

> **Current Release Branch (`n1-v2-refinement`):** Includes the approved **Graphite, Silver & Orange N1 redesign (Passes 1–3)** with the interactive 24-frame metallic prism, redesigned Study Board & app icon, unified task search, refined Studios & Tools directory, and all Phases 20–40 functional and privacy fixes ([Phase 20 Report](docs/n1-v2/PHASE_20_REPORT.md), [Phase 21 Report](docs/n1-v2/PHASE_21_REPORT.md), [Phase 22 Report](docs/n1-v2/PHASE_22_REPORT.md)).

---

## Visual Showcase

![N1 Home — Graphite Dark](docs/screenshots/n1-redesign/home-desktop-dark.png)
*Redesigned N1 Home (`/`) — Graphite, silver & orange design system, interactive 24-frame metallic prism (lazy WebP rotation), unified task search (`Ctrl+K` / `⌘K`), six hairline-divided Quick tools, and dynamic personal shortcuts.*

| Home — Warm Paper Light (`/`) | Study Board — Dark (`/board/[code]`) |
|---|---|
| ![N1 Home Light](docs/screenshots/n1-redesign/home-desktop-light.png) | ![Study Board Dark](docs/screenshots/n1-redesign/board-desktop-dark.png) |

| All Tools Directory (`/tools`) | Studios Directory (`/tools?view=studios`) |
|---|---|
| ![All Tools Directory](docs/screenshots/n1-redesign/tools-desktop-dark.png) | ![Studios Directory](docs/screenshots/n1-redesign/studios-desktop-dark.png) |

| Image Studio (`/studio/image`) | Drop Transfer (`/drop`) |
|---|---|
| ![Image Studio Workbench](docs/screenshots/n1-redesign/studio-image-desktop-dark.png) | ![Drop Transfer](docs/screenshots/n1-redesign/drop-desktop-dark.png) |

| Study Board — Light (`/board/[code]`) | Command Center (`Ctrl+K` / `⌘K`) |
|---|---|
| ![Study Board Light](docs/screenshots/n1-redesign/board-desktop-light.png) | ![Command Center](docs/screenshots/n1-redesign/command-center-desktop-dark.png) |

| Mobile Home (`390×844`) | Mobile Study Board (`390×844`) |
|---|---|
| ![Mobile Home](docs/screenshots/n1-redesign/home-mobile-dark.png) | ![Mobile Study Board](docs/screenshots/n1-redesign/board-mobile-dark.png) |

---

## Four Core Pillars & Six Processing Studios

| Area | Route | Key Capabilities |
|---|---|---|
| **N1 Drop** | `/drop`, `/d/[code]` | Anonymous temporary server sharing (`<= 50 MB`/file, `200 MB` total) & text (`<= 10,000` chars) over HTTPS, `15m–7d` expiry, salted `bcryptjs` passphrases, single-opening view limits, burn-after-reading, streaming ZIP, QR ShareSheet, atomic file unlink & text purge |
| **Study Board** | `/board`, `/board/[code]` | Real-time multiplayer HTML5 canvas via `/ws/board`, `9` academic templates, host role/kick (`SEC-10`), `allowParticipantEditing`, chat, PNG/SVG/JSON export, **optional P2P Live Voice Chat** (audio-only, max `5` voice participants, listen-only, Push-to-Talk `Alt+V`) |
| **Quably Duel** | `/duel`, `/duel/[code]` | Authoritative server-timed 60s 1v1 technical quiz matches (`10` tracks, `53` questions) over `/ws/duel` + post-match Board review handoff |
| **Developer Toolbox** | `/tools`, `/tools/[slug]` | `32` browser-local utilities (code-split via `ToolRunner`) including Universal Batch Image Converter (`HEIC`/`AAE`/`WebP`/`BMP`), Regex Worker, Cron Parser, JWT Inspector, Diff, Unit & GST Calculators |
| **N1 Image Studio** | `/studio/image` | Non-destructive `30`-step `EditRecipe`, crop/rotate/adjustments, watermarks, permanent opaque redaction, EXIF GPS strip, target-KB compression, SVG XXE guard, `ICO`/`BMP`, `SHA-256`/`dHash` duplicates, collage, sanitized ZIP |
| **N1 PDF Studio** | `/studio/pdf` | Lazy PDF.js local worker (`/workers/pdf.worker.min.mjs`, eval/scripting off) + `pdf-lib`: virtualized thumbnails, merge/split ZIP/reorder/rotate, Images↔PDF, embedded text extraction, annotations & visual signatures, metadata scrub |
| **N1 Developer Studio** | `/studio/developer` | JSON/YAML (`CORE_SCHEMA`)/TOML/XML (XXE-blocked)/CSV (formula-safe)/TS generator, isolated opaque-origin (`allow-scripts`) HTML/CSS/JS Sandbox, browser API Client, self-hosted `sql.js` WASM SQLite 3 Worker, sanitized Mermaid |
| **N1 File Studio** | `/studio/file` | Non-destructive batch rename + ZIP export, traversal/bomb-blocking ZIP inspector/extractor, folder analyzer, exact byte + `SHA-256` duplicates, `SHA-256`/`512` manifests, `AES-256-GCM` + `PBKDF2-SHA-256` (`600,000` iters, `N1ENC02` AAD header binding) encryption |
| **N1 Local OCR Studio** | `/studio/ocr` | Self-hosted Tesseract LSTM WASM workers (`/workers/tesseract/`), on-demand cached `eng`/`hin`/`tel` packs, crop/threshold preprocessing, scanned PDF recognition, TXT/JSON + Latin Searchable PDF export |
| **N1 Audio & Video Studio** | `/studio/media` | Native Web Audio, `WebCodecs` & `MediaRecorder` + `mp4-muxer`/`webm-muxer`/`gifenc`/`lamejs`: WAV/MP3/WebM/MP4/GIF transcode, trim, normalize, waveform, mic/screen capture, SRT↔VTT |

### All 22 Implemented N1 2.0 Capabilities
1. Responsive adaptive shell (`320px–3840px`, Dark & Light themes)
2. Remediation of legacy hydration, security, Sync & Worker defects
3. Shared `N1ProcessingEngine`, `AdaptiveJobScheduler` & `SharedAssetStore` (OPFS/IDB/RAM)
4. Lazy Global Command Center (`Ctrl+K`/`Cmd+K`) with offline gating & fuzzy aliases
5. Multi-Tool Tabbed & Split Workspace (`/workspace`, `32/32` scoped tool states)
6. **N1 Lens** (`/inspect`) magic-byte, metadata, archive & streaming SHA-256/512 inspector
7. **N1 Clipboard** RAM-only Smart Shelf (`25` items / `120 MB`, secret masking)
8. **N1 Activity** background job queue (pause/retry/cancel/detach/ETA)
9. Opt-in versioned IndexedDB **Session Recovery** (`Restore Session` / `Start Fresh`, secret stripping)
10. Installable **Offline PWA** (`/manifest.webmanifest`, `/sw.js` excluding live/private APIs, optional worker packs)
11. Interactive **Privacy Center** (`/privacy`, genuine `navigator.storage.estimate()`, active-job-protected clears)
12. Customizable **Personal Dashboard** (`/dashboard`) & tool collections
13–17. **Image, PDF, Developer, File, and Local OCR Studios**
18. **N1 Flow** (`/flow`) lazy React Flow DAG composer & mobile step editor (`23` verified headless nodes)
19. **Workflow Library & Operation Presets** (`7` templates, `7` presets, explicit allowlist sanitization)
20. **Cross-Pillar Handoffs** (Studio/Flow ↔ Lens ↔ Clipboard ↔ Drop ↔ Board ↔ Duel)
21. **N1 Audio & Video Studio** (`/studio/media`)
22. **QR Device Pairing** (`/pair`, single-use codes, mutual confirmation, WebRTC P2P + explicit Drop fallback)

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (Next.js 15.5.31 / React 19 / Workers / SW)"] -->|HTTPS App Shell & Static| Vercel["Vercel (@n1/web)"]
  User -->|REST API & Multipart| Render["Render API (@n1/api - Express 4.22 / Node 22)"]
  User -->|WSS /ws/board, /ws/duel, /ws/pair| Render
  User -.->|100% Local OPFS / Canvas / WebCrypto / WASM| Local["6 Studios + Flow + 32 Tools (Zero Upload)"]
  Render -->|Mongoose 9| Mongo["MongoDB (Ephemeral TTL & Metadata)"]
  Render -->|fs streams| Disk["Ephemeral Disk (storage/drops)"]
```

- **Monorepo Packages:** `@n1/shared` -> `@n1/config`, `@n1/validation` -> `@n1/api` & `@n1/web`.
- **Governance & Deep Architecture Docs:** [ARCHITECTURE.md](docs/n1-v2/ARCHITECTURE.md), [FLOW_ARCHITECTURE.md](docs/n1-v2/FLOW_ARCHITECTURE.md), [SECURITY_AUDIT_FINAL.md](docs/n1-v2/SECURITY_AUDIT_FINAL.md), [PROCESSING_ENGINE.md](docs/n1-v2/PROCESSING_ENGINE.md).

---

## Technology Stack

- **Frontend:** Next.js `15.5.31` (App Router), React `19`, TypeScript `5.8`, Tailwind CSS `3.4`, Three.js / `@react-three/fiber` (lazy), `motion` (`LazyMotion`), `@xyflow/react` (lazy), Web Workers, Service Worker API, Web Crypto API.
- **Backend:** Node.js `22`, Express `4`, `ws`, Mongoose `9` / MongoDB, `helmet`, `cors`, `express-rate-limit`, `multer`, `bcryptjs`, `archiver`, Zod `3`.
- **Client Engines:** `pdfjs-dist`, `pdf-lib`, `tesseract.js` (`eng`/`hin`/`tel` CDN traineddata), `sql.js`, `heic-to`, `fflate`, `exifr`, `utif2`, `dompurify`, `marked`, `mermaid`, `js-yaml`, `smol-toml`, `mp4-muxer`, `webm-muxer`, `gifenc`, `@breezystack/lamejs`, `qrcode`.

---

## Local Development

```bash
git clone https://github.com/Thanniru-yaswanth03/N1.git
cd N1
pnpm install
cp .env.example .env # configure MONGODB_URI and non-default local secrets
pnpm build
pnpm dev:api   # http://127.0.0.1:5000
pnpm dev:web   # http://localhost:3000
```

### Environment Variable Names (No Secret Values Stored)
- **API (`apps/api`):** `NODE_ENV`, `PORT`, `CLIENT_URL`, `API_URL`, `TRUST_PROXY`, `MONGODB_URI`, `STORAGE_DRIVER`, `LOCAL_STORAGE_PATH`, `MAX_FILE_SIZE_BYTES`, `MAX_TOTAL_DROP_SIZE_BYTES`, `MAX_FILES_PER_DROP`, `MAX_TEXT_CHARACTERS`, `JWT_SECRET`, `PASSWORD_PEPPER`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `CLEANUP_INTERVAL_SECONDS`, `TOMBSTONE_RETENTION_SECONDS`, `DISABLE_RATE_LIMITS`, `S3_*` *(declared in `env.ts`; S3 implementation inactive in local driver)*.
- **Web (`apps/web`):** `NEXT_PUBLIC_API_URL`, `NODE_ENV`, optional `NEXT_PUBLIC_VOICE_STUN_URLS` & `NEXT_PUBLIC_VOICE_TURN_URLS` (see [docs/VOICE_TURN_SETUP.md](docs/VOICE_TURN_SETUP.md)).

### Running Tests & Quality Gates

```bash
pnpm typecheck
pnpm lint
pnpm --filter @n1/web lint
pnpm test           # Runs all 45 unit/integration suites (504 tests)
pnpm build          # Builds shared packages + API + 60 Next.js routes
pnpm exec playwright test --reporter=list   # Runs E2E suite (requires running API & Web + MongoDB)
```

---

## Privacy Model, Supported Browsers & Known Limitations

- **Local vs. Server-Mediated:** All 32 Utilities, 6 Studios, N1 Flow, Lens, Smart Clipboard, Activity, Offline Packs, and Session Recovery execute inside your browser without uploading user files (File Studio provides optional `AES-256-GCM` encryption with `PBKDF2-SHA-256` 600,000 iterations). **Drop**, **Study Board**, **Quably Duel**, **QR Pairing**, **API Client**, and first-time Local OCR runtime/language-pack downloads use HTTPS/WebSockets; Drop payloads sit unencrypted in temporary server storage until expiry, burn, or deletion (minimal status/moderation records and unencrypted `localStorage` Recent Drops may remain).
- **Command Palette Shortcut:** `Ctrl+K` on Windows/Linux and `Cmd+K` (`⌘K`) on macOS.
- **Supported Browsers (Verified via Headless Emulation):** Latest Chromium, Firefox, and WebKit across `320px–3840px` (`Dark` / `Light` themes and `Reduced Motion`). Physical iOS Safari / Android Chrome hardware testing remains external to CI.
- **Known Platform Boundaries ([KNOWN_LIMITATIONS.md](docs/n1-v2/KNOWN_LIMITATIONS.md)):** Render free tier uses ephemeral local container disk (`STORAGE_DRIVER=local`); WebSocket rooms & P2P `/pair` / Study Board voice signaling are single-process without a default TURN relay server (strict corporate/symmetric NATs may require optional TURN per [docs/VOICE_TURN_SETUP.md](docs/VOICE_TURN_SETUP.md)); Hindi/Telugu OCR outputs preserve full Unicode in `.TXT`/`.JSON` while Searchable PDF skips non-WinAnsi glyphs; Media codecs depend on native WebCodecs/Web Audio availability per browser.

---

## Contributing & License Notice

Contributions to feature branches targeting development stabilization are welcome; run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` before opening pull requests, and never commit `.env*` secrets or build artifacts.

**License Status:** This repository does not currently contain a root `LICENSE` file. Production dependencies include mixed permissive (`MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`, `0BSD`) and weak/reciprocal copyleft (`LGPL-3.0` via `heic-to` & `@breezystack/lamejs`, `MPL-2.0` via `dompurify`, `EPL-2.0 OR GPL-3.0-or-later` via transitive `elkjs` inside `mermaid`) packages. Attribution files (including `apps/web/public/workers/tesseract/LICENSE`) must be preserved when redistributing.
