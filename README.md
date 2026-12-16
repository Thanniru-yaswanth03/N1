# ⚡ N1 — Privacy-First Temporary Sharing & Anonymous Productivity Platform

<div align="center">

[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-n1--pi--eight.vercel.app-7928CA?style=for-the-badge&logo=vercel&logoColor=white)](https://n1-pi-eight.vercel.app)
[![API Health](https://img.shields.io/badge/⚡_API_Status-Live_on_Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://n1-api.onrender.com/health)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Thanniru--yaswanth03%2FN1-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Thanniru-yaswanth03/N1)

<br/>

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15.5.26-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.22.3-000000?style=flat-square&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9.10-47A248?style=flat-square&logo=mongodb&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSockets-ws_8.22-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Unit_Tests](https://img.shields.io/badge/Unit_&_Integration-463_Passed_(Sequential)-success?style=flat-square)
![E2E_Tests](https://img.shields.io/badge/Playwright_E2E-107%2F107_Passed-success?style=flat-square)
![Branch](https://img.shields.io/badge/N1_2.0_Branch-Phase_16_Complete-7C3AED?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-blueviolet?style=flat-square)

<br/>

### **Zero Accounts. Zero Tracking. Zero Permanent Retention. ₹0 Budget Guaranteed.**

A privacy-first web ecosystem combining self-destructing file & text drops, real-time collaborative whiteboards, competitive 1v1 technical duels, **N1 Image Studio (`/studio/image`)**, **N1 PDF Studio (`/studio/pdf`)**, **N1 Developer Studio (`/studio/developer`)**, **N1 File Studio (`/studio/file`)**, **N1 Local OCR Studio (`/studio/ocr`)**, **N1 Audio & Video Studio (`/studio/media`)**, **N1 Flow (`/flow`)**, **N1 Lens (`/inspect`)**, and **32 client-side developer & media utilities**.

> **Development Status:** Production (`main` @ `d559746`) serves N1 v1.1. **N1 2.0** development is active on branch `n1-v2` (**Phase 18 Complete** — Final visual polish & UX refinement fixing `768px` tablet navbar clipping, mobile `Toast` / `MobileBottomNav` overlap, `text-n1-accent-fg` button contrast across 9 studios/flows, `36–40px` touch targets, `Spatial Core` captions, and outdated `Argon2id` -> `bcryptjs` UI copy; see [docs/n1-v2/PHASE_18_REPORT.md](docs/n1-v2/PHASE_18_REPORT.md); **Phase 19** remains scheduled in [docs/n1-v2/ROADMAP.md](docs/n1-v2/ROADMAP.md)).

[Explore Live Web App](https://n1-pi-eight.vercel.app) • [API Endpoint](https://n1-api.onrender.com/health) • [Deployment Guide](#-zero-cost-production-deployment) • [Documentation](#-documentation-index)

</div>

---

## 📸 Platform Showcase

<div align="center">
  <img src="docs/screenshots/n1-v2-phase18/portal-desktop-dark.png" alt="N1 2.0 Portal & Synchronized Spatial Core" width="95%" style="border-radius: 12px;" />
  <p><em>N1 2.0 Portal (Precision Obsidian Dark) — Interactive N1 Spatial Core synchronized with Quick Studio Dock, local utilities, and instant Drop retrieval.</em></p>
  <img src="docs/screenshots/n1-v2-phase18/developer-studio-desktop-dark.png" alt="N1 Developer Studio Dark Theme" width="47%" style="border-radius: 10px;" />
  <img src="docs/screenshots/n1-v2-phase18/image-studio-desktop-light.png" alt="N1 Image Studio Light Theme" width="47%" style="border-radius: 10px;" />
  <p><em>N1 Developer Studio (Obsidian Dark) &amp; N1 Image Studio (Warm Mineral Paper Light) — Unified semantic tokens, local Worker processing, and responsive multi-pane layouts.</em></p>
</div>

<br/>

<div align="center">
  <table width="100%">
    <tr>
      <td width="42%" align="center">
        <img src="docs/screenshots/n1-v2-phase06/workspace-split-desktop.png" alt="N1 2.0 Multi-Tool Split Workspace" width="100%" />
        <br/><strong>Multi-Tool Split Workspace (`/workspace`)</strong>
      </td>
      <td width="40%" align="center">
        <img src="docs/screenshots/n1-v2-phase06/dashboard-dark.png" alt="Customizable Personal Dashboard Dark Theme" width="100%" />
        <br/><strong>Personal Dashboard & Collections (`/dashboard`)</strong>
      </td>
      <td width="18%" align="center">
        <img src="docs/screenshots/n1-v2-phase06/command-center-mobile.png" alt="Mobile Global Command Center" width="100%" />
        <br/><strong>Mobile Command Center (`390×844`)</strong>
      </td>
    </tr>
    <tr>
      <td width="42%" align="center">
        <img src="docs/screenshots/n1-v2-phase06/command-center-desktop.png" alt="Global Command Center Desktop Palette" width="100%" />
        <br/><strong>Global Command Center (`Ctrl+K`)</strong>
      </td>
      <td width="40%" align="center">
        <img src="docs/screenshots/n1-v2-phase04/tools-desktop-light.png" alt="Tools Studio Sidebar & Mineral Paper Light Theme" width="100%" />
        <br/><strong>Tools Studio + Sidebar (`Light 1440×900`)</strong>
      </td>
      <td width="18%" align="center">
        <img src="docs/screenshots/n1-v2-phase04/tools-mobile-dark.png" alt="Mobile Bottom Dock & Tools Workbench" width="100%" />
        <br/><strong>Mobile Dock (`390×844`)</strong>
      </td>
    </tr>
  </table>
</div>

---

## 🌟 Core Value Pillars

| Pillar | How N1 Implements It |
| :--- | :--- |
| **🚫 Zero Accounts** | No email signups, no phone numbers, no Google OAuth, and zero persistent user profiles. Visitors use features immediately with 100% anonymity. |
| **⏳ Strict Self-Destruction** | Every upload and room carries a mandatory lifecycle timer (15 mins to 7 days). An automated background worker irreversibly purges files from disk and wipes database metadata upon expiry. |
| **🛡️ Deep-Defense Security** | Magic-byte binary verification, `bcryptjs` (`12` rounds) + HMAC unlock tokens, cryptographic owner deletion tokens, and salted SHA-256 IP hashing with zero raw IP persistence. |
| **💸 ₹0 / $0 Free Architecture** | Engineered from ground up to deploy 100% free forever on Vercel Hobby, Render Web Services, and MongoDB Atlas M0 without paid third-party dependencies. |
| **⚡ 100% Client-Side Privacy Tools** | **32 utilities** run inside the browser using Web APIs (Canvas, Web Crypto, Web Workers, OPFS). Not a single byte of user tool input is uploaded to servers. |

---

## 📦 Comprehensive Feature Breakdown

### 1. The Ephemeral Drop Engine (Secure Temporary Sharing)

The flagship engine for exchanging sensitive files, credentials, logs, and code snippets with zero data footprint.

<div align="center">
  <img src="docs/screenshots/drop-create-desktop.png" alt="Drop Creation Interface" width="95%" style="border-radius: 10px;" />
  <p><em>Drop Creation Engine supporting dual File & Text modes, password protection, and live expiration presets.</em></p>
</div>

#### Key Capabilities:
- **Dual Sharing Modes:**
  - **File Mode:** Upload up to 10 files per drop (up to 50 MB per file, 200 MB total) with real-time percentage progress indicators.
  - **Text Mode:** Share sensitive code snippets, keys, or Markdown notes (up to 10,000 characters) with syntax formatting and one-click copy.
- **Strict Expiration Presets:** Choose lifespans of `15 Minutes`, `1 Hour`, `6 Hours`, `24 Hours`, or `7 Days` with live second-by-second countdown urgency cards.
- **Burn-After-Reading:** Automatically deletes the drop and purges disk storage immediately after the recipient's first successful view.
- **`bcryptjs` Password Protection:** Optional drop locks hashed with `bcryptjs` (`12` rounds). Unlocking issues a short-lived HMAC token (`x-unlock-token`) capped to drop expiration.
- **Cryptographic Owner Deletion Token:** The drop creator receives a private secret token enabling instant voluntary purging from any device prior to scheduled expiration.
- **Multi-File Streaming ZIP:** Recipients can download files individually or stream an on-the-fly multi-file `.zip` archive generated in memory via Node.js streams without consuming server disk.
- **High-Contrast QR Code:** Instant scan-to-mobile QR codes for frictionless desktop-to-smartphone transfer.

<div align="center">
  <table width="100%">
    <tr>
      <td width="33%" align="center">
        <img src="docs/screenshots/drop-success-desktop.png" alt="Drop Created Success Screen" width="100%" />
        <br/><strong>Drop Created Screen</strong><br/><em>Share URL, 6-char code & QR</em>
      </td>
      <td width="33%" align="center">
        <img src="docs/screenshots/drop-recipient-desktop.png" alt="Drop Recipient View" width="100%" />
        <br/><strong>Recipient Download Portal</strong><br/><em>Single file & multi-file ZIP stream</em>
      </td>
      <td width="33%" align="center">
        <img src="docs/screenshots/drop-expiry-urgency-card.png" alt="Drop Urgency Countdown" width="100%" />
        <br/><strong>Live Urgency Card</strong><br/><em>Second-by-second TTL countdown</em>
      </td>
    </tr>
  </table>
</div>

---

### 2. Study Board (Real-Time Collaborative Whiteboard)

A zero-latency, anonymous collaborative canvas built on persistent WebSockets (`/ws/board`) for study groups, system design sessions, and technical brainstorming.

<div align="center">
  <img src="docs/screenshots/board-workspace-desktop.png" alt="Study Board Interactive Workspace" width="95%" style="border-radius: 10px;" />
  <p><em>Active collaborative canvas loaded with the System Architecture Flowchart template, live peer count, 24h countdown clock, and full vector toolbar.</em></p>
</div>

#### Key Capabilities:
- **Instant Rooms & Zero Logins:** Create or join via 6-character room codes (`/board/{CODE}`). Visitors are automatically assigned colorful anonymous animal handles (e.g. *Anonymous Falcon*, *Anonymous Lynx*).
- **Multiplayer State Sync:** Low-latency WebSocket broadcasting synchronizes live cursor pointers, element creation, movement, editing, and deletion across all connected peers.
- **Comprehensive Vector Drawing Tools:**
  - Freehand Pen with smooth quadratic bezier curves and variable thickness.
  - Rectangles, Circles, Ellipses, Arrows, and Dynamic Connection Lines.
  - In-place canvas Text editing and colorful Sticky Notes.
  - Element Eraser with visual hover highlights.
- **Curated Architecture Templates:** One-click template loaders for **Flowcharts**, **System Design Blocks**, **Binary Trees**, and **Coordinate Grids**.
- **Vector & Raster Exports:** Export the full board to **PNG Image**, **SVG Vector**, or **JSON Element Data** for local backup.
- **24-Hour Automated Room Expiry:** Rooms persist across browser refreshes via MongoDB snapshots and automatically expunge 24 hours after creation.

<div align="center">
  <table width="100%">
    <tr>
      <td width="65%" align="center">
        <img src="docs/screenshots/board-landing-desktop.png" alt="Study Board Hub" width="100%" />
        <br/><strong>Study Board Hub & 9 Starter Templates</strong><br/><em>Flowchart, Mind Map, CS Architecture, and Math presets</em>
      </td>
      <td width="35%" align="center">
        <img src="docs/screenshots/board-landing-mobile.png" alt="Mobile Study Board Hub" width="100%" />
        <br/><strong>Responsive Mobile Hub</strong><br/><em>Frictionless touch-first board launching</em>
      </td>
    </tr>
  </table>
</div>

---

### 3. Quably Duel (Real-Time 1v1 Technical Arena)

A competitive, timed 1v1 quiz arena built over WebSockets (`/ws/duel`) to test technical skills in fast-paced head-to-head battles.

<div align="center">
  <img src="docs/screenshots/duel-workspace-desktop.png" alt="Quably Duel Arena" width="95%" style="border-radius: 10px;" />
  <p><em>Real-time head-to-head technical battle with live synchronized 60-second clock, code snippets, and opponent progress streaming.</em></p>
</div>

#### Key Capabilities:
- **Instant Matchmaking & Private Rooms:** Jump into a global matchmaking queue or create a private room code for direct peer invites.
- **Authoritative Server Clock:** A synchronized 60-second countdown runs authoritatively on the backend server to eliminate client clock manipulation or score fraud.
- **Live Opponent Progress:** Real-time WebSocket streaming of your opponent's question progress and current score bar.
- **Dynamic Question Pool:** Randomized technical multiple-choice questions spanning **Data Structures**, **Algorithms**, **Web Fundamentals**, and **Logic Puzzles**.
- **Speed Bonus Scoring:** Correct answers earn baseline points plus dynamic bonus points based on answering speed.
- **Disconnection Handling & Rematch:** 15-second grace period for unexpected disconnections, followed by end-game result breakdown and one-click rematch requests.

<div align="center">
  <table width="100%">
    <tr>
      <td width="50%" align="center">
        <img src="docs/screenshots/duel-landing-desktop.png" alt="Duel Competencies & Configuration" width="100%" />
        <br/><strong>Competency Selection Hub</strong><br/><em>10 technical categories, difficulty, & challenge codes</em>
      </td>
      <td width="50%" align="center">
        <img src="docs/screenshots/duel-client-a-queue.png" alt="Duel Matchmaking Queue" width="100%" />
        <br/><strong>Matchmaking Queue</strong><br/><em>Live WebSocket matchmaking with queue position tracker</em>
      </td>
    </tr>
  </table>
</div>

---

### 4. Developer & Productivity Toolbox (32 Local Browser Tools)

An offline-first suite of **32 browser-local utilities** located at `/tools`, including the **Universal Batch Image Converter** (`/tools/image-converter`). **100% runs inside the browser via Web Workers, Canvas API, OPFS, and Web Crypto — zero server uploads.**

<div align="center">
  <img src="docs/screenshots/tools-directory-desktop.png" alt="Developer Toolbox Directory" width="95%" style="border-radius: 10px;" />
  <p><em>The full 32 browser utilities suite — categorized, searchable, and running 100% locally on your machine.</em></p>
</div>

<div align="center">
  <table width="100%">
    <tr>
      <td width="33%" align="center">
        <img src="docs/screenshots/n1-v2-phase01/w320__board_code.png" alt="Study Board 320px Mobile" width="100%" />
        <br/><strong>Study Board (320px Mobile)</strong>
      </td>
      <td width="33%" align="center">
        <img src="docs/screenshots/n1-v2-phase01/w768__board_code.png" alt="Study Board 768px Tablet" width="100%" />
        <br/><strong>Study Board (768px Tablet)</strong>
      </td>
      <td width="33%" align="center">
        <img src="docs/screenshots/n1-v2-phase01/w1440__tools_cron_parser.png" alt="Real Cron Parser & Explainer" width="100%" />
        <br/><strong>Cron Parser & Explainer (1440px)</strong>
      </td>
    </tr>
  </table>
</div>

#### Available Tool Categories (32 Tools Verified in `apps/web/src/lib/tools-data.ts`):
- **Developer Tools (11):** JSON Formatter & Validator, Base64 Encoder/Decoder, URL Encoder/Decoder, JWT Debugger, UUID v4 Generator, Hash Generator, QR Code Generator, Regex Tester, HTML Entity Encoder/Decoder, Unix Timestamp Converter, Cron Expression Tool.
- **Text Utilities (8):** Word & Character Counter, Text Case Converter, Diff Checker, Markdown Previewer, Lorem Ipsum Generator, URL Slug Generator, Line Sorter, String Escaper.
- **Calculators (5):** Percentage Calculator, Unit Converter, Indian GST Calculator, Aspect Ratio Calculator, Age Calculator.
- **Image & PDF (8):** **Universal Batch Image Converter** (HEIC/HEIF via `heic-to`, TIFF via `utif2`, verified 24/32-bit BMP, JPG/PNG/WebP/AVIF, Apple `.AAE` sidecar matching, Worker pool, OPFS cache, EXIF/GPS stripping, streaming split ZIP), Image Compressor, Image Resizer, JPG to PNG, SVG to PNG, JPG to PDF, Color Converter, Image Metadata Inspector.

---

### 5. Admin & Moderation Console

Accessible at `/admin` for privacy-respecting platform observability and automated abuse mitigation.

<div align="center">
  <table width="100%">
    <tr>
      <td width="50%" align="center">
        <img src="docs/screenshots/admin-login-desktop.png" alt="Admin Portal Login" width="100%" />
        <br/><strong>Secure Admin Authentication</strong><br/><em>Scoped passphrase key entry & SHA-256 IP signing</em>
      </td>
      <td width="50%" align="center">
        <img src="docs/screenshots/admin-authenticated-desktop.png" alt="Admin Metrics Dashboard" width="100%" />
        <br/><strong>Live Operations & Drops Moderation</strong><br/><em>Active drop tracking, storage quotas, and 1-click purges</em>
      </td>
    </tr>
  </table>
</div>

- **Anonymous Abuse Queue:** Visitors can flag malicious or infringing drops. Reports are queued for one-click admin review and purge.
- **Instant Drop Expunging:** Instantly purges illegal content and deletes physical files from server storage.
- **Salted SHA-256 IP Blocking:** Blocks repeat malicious actors without storing raw, identifiable IP addresses.
- **Live Platform Telemetry:** Real-time server health, active WebSocket connections, memory utilization, disk consumption, and drop counts.

---

### 6. Design System & Accessibility

Built using a custom **Cyber-Minimalist Dark Theme** with violet-indigo fluorescent accents, high WCAG contrast ratios, and native responsiveness.

<div align="center">
  <img src="docs/screenshots/design-system-desktop.png" alt="N1 Design System Showcase" width="95%" style="border-radius: 10px;" />
  <p><em>The N1 design system showcase (`/design-system`) demonstrating tokens, badges, typography, cards, and modal components.</em></p>
</div>

---

## 🔒 Deep Defense Security Architecture

```
Incoming Request
      │
      ▼
┌────────────────────────────────────────────────────────┐
│ 1. Helmet Security Headers (Strict CSP, HSTS, X-Frame) │
└─────────────────────────┬──────────────────────────────┘
                          │
                          ▼
┌────────────────────────────────────────────────────────┐
│ 2. Salted SHA-256 IP Hasher & Tiered Rate Limiters     │
└─────────────────────────┬──────────────────────────────┘
                          │
                          ▼
┌────────────────────────────────────────────────────────┐
│ 3. NoSQL Injection Stripper (Sanitizes Mongo operators)│
└─────────────────────────┬──────────────────────────────┘
                          │
                          ▼
┌────────────────────────────────────────────────────────┐
│ 4. Magic Byte Binary Inspector (First 512 bytes on disk)│
└─────────────────────────┬──────────────────────────────┘
                          │
                          ▼
┌────────────────────────────────────────────────────────┐
│ 5. Partitioned Storage Isolation (storage/drops/YYYY-MM)│
└────────────────────────────────────────────────────────┘
```

- **Magic Byte Signature Inspection:** Validates binary file headers (first 512 bytes) on disk before allowing downloads, rejecting disguised executables (`.exe`, `.bat`, `.sh`, `.elf`) attempting to masquerade as innocent images or documents.
- **MIME & Extension Whitelisting:** Strict two-stage check against dangerous file types.
- **Path Traversal Guards:** File names are sanitized and forced into partitioned directories (`storage/drops/YYYY-MM/{uuid}.{ext}`). Absolute paths and directory traversal (`../`) are systematically rejected.
- **NoSQL Injection Sanitizer:** Middleware recursively strips MongoDB query operators (`$gt`, `$ne`, `$where`, `$regex`) and dot notation from all incoming JSON payloads.
- **Salted SHA-256 IP Hashing:** Platform rate-limiters and abuse tracking hash client IP addresses using a server-side salt. Raw user IP addresses are **never written to the database**.
- **Hardened HTTP Headers:** Helmet configured with strict Content Security Policy (CSP), `X-Content-Type-Options: nosniff`, `frameguard: deny`, and strict CORS policies.

---

## 🛠️ Technology Stack

```
Frontend:    Next.js 15.5.26 (App Router) + React 19.3.0 + TypeScript 5.9.3 + Tailwind CSS 3.4.19
Backend:     Node.js 22 + Express 4.22.3 + TypeScript + WebSockets (ws 8.22.0)
Database:    MongoDB (Mongoose 9.10.2)
Storage:     Local disk streams (storage/drops/YYYY-MM); S3/R2 driver planned in N1 2.0 Phase 17
Validation:  Zod 3.25.76 (Unified @n1/validation schemas)
Security:    bcryptjs 3.0.3 + Helmet 8.3.0 + DOMPurify 3.5.1 + Crypto HMAC/SHA-256 + Magic-Byte Inspection
Media/Tools: heic-to 1.6.7 + fflate 0.8.4 + exifr 7.1.3 + utif2 4.1.0 + pdf-lib 1.17.1 + marked 18.4.1 + cron-parser 5.10.7 + cronstrue 3.66.0 + qrcode 1.5.4
Testing:     Vitest (3.2.7 / 5.0.2) + Supertest 7.3.0 + Playwright 1.63.0
Deployment:  Vercel (Frontend / Preview Branches) + Render.com (Backend API & WS) + MongoDB Atlas M0
```

---

## 📁 Monorepo Structure

```
PROJECT_N1/
├── apps/
│   ├── web/                         # Next.js 15 Frontend Application
│   │   ├── src/app/                 # App Router (/drop, /board, /duel, /tools, /admin)
│   │   ├── src/components/          # UI Components, Canvas Whiteboard, Tools, Modals
│   │   ├── src/lib/                 # API Client, Board & Duel WebSocket clients
│   │   └── tailwind.config.ts       # Design system tokens, typography, and palette
│   │
│   └── api/                         # Express Backend API & WebSocket Engine
│       ├── src/config/              # Environment, Database, and Rate Limit configurations
│       ├── src/controllers/         # Request handling and orchestrations
│       ├── src/database/            # Mongoose schemas, TTL indexes, and connection
│       ├── src/middlewares/         # Security, validation, and error handlers
│       ├── src/routes/              # REST Endpoints (/api/drop, /api/board, /api/duel, /api/admin)
│       ├── src/security/            # Magic-byte check, token signing, password hashing
│       ├── src/services/            # DropService, ExpirationService, StorageService
│       └── src/websocket/           # Board & Duel WebSocket servers
│
├── packages/
│   ├── shared/                      # Shared types, enums, constants, and interfaces
│   ├── config/                      # Server defaults and design system tokens
│   └── validation/                  # Zod validation schemas across full stack
│
├── docs/screenshots/                # High-resolution platform showcase screenshots
├── DEPLOYMENT_GUIDE.md              # Zero-cost production deployment blueprint
├── render.yaml                      # Blueprint configuration for Render.com
├── vercel.json                      # Build & output configuration for Vercel
├── pnpm-workspace.yaml              # PNPM workspace definition
└── package.json                     # Monorepo build, lint, and test scripts
```

---

## 🚀 Getting Started (Local Development)

### Prerequisites

- **Node.js:** v20.0.0 or higher
- **PNPM:** v9.0.0 or higher (`npm install -g pnpm`)
- **MongoDB:** Local MongoDB instance running on `localhost:27017` (or MongoDB Atlas free cluster URI)

### Quick Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Thanniru-yaswanth03/N1.git
   cd N1
   ```

2. **Install all dependencies:**
   ```bash
   pnpm install
   ```

3. **Configure Environment Variables:**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   *(All defaults in `.env.example` are pre-configured to run out of the box at ₹0 cost!)*

4. **Start Development Servers:**
   - **Terminal 1 (Backend API & WebSockets):**
     ```bash
     pnpm dev:api
     ```
     *API starts at `http://localhost:5000` (Health check: `/health`).*

   - **Terminal 2 (Next.js Frontend):**
     ```bash
     pnpm dev:web
     ```
     *Frontend opens at `http://localhost:3000`.*

---

## 🧪 Running Automated Tests & Phase 06 Verification Status

```bash
# Run TypeScript compilation checks across all workspace packages (0 errors)
pnpm typecheck

# Run ESLint across monorepo & Next.js (0 errors)
pnpm lint
pnpm --filter @n1/web lint

# Run unit & integration suites sequentially (root script uses --workspace-concurrency=1)
pnpm test

# Build production bundles for all packages and Next.js (51 static/dynamic routes)
pnpm build

# Run full Playwright E2E suite against built local servers
npx playwright test
```

> **Verified Phase 06 Gate (`n1-v2`):** All post-final-edit checks (`pnpm typecheck`, root & `@n1/web` ESLint, **425 / 425** sequential unit/integration tests across 30 files, **51 / 51** built Next.js routes including `/workspace: 140 kB` and `/dashboard: 141 kB`, **93 / 93** Chromium Playwright E2E tests, **48** viewport/zoom overflow checks across `320px–3840px`, interactive performance timing, and Chromium/Firefox/WebKit smoke checks) are recorded canonically in **[docs/n1-v2/PHASE_06_REPORT.md](docs/n1-v2/PHASE_06_REPORT.md)** and [docs/n1-v2/TEST_RESULTS.md](docs/n1-v2/TEST_RESULTS.md).

## ⚙️ Environment Variables & Browser Compatibility

- **Variables (configure in `.env` from `.env.example`, never commit secrets):**
  - Core: `NODE_ENV`, `PORT`, `API_URL`, `CLIENT_URL`, `NEXT_PUBLIC_API_URL`, `MONGODB_URI`
  - Storage & Limits: `STORAGE_DRIVER`, `LOCAL_STORAGE_PATH`, `MAX_FILE_SIZE_BYTES`, `MAX_TOTAL_DROP_SIZE_BYTES`, `MAX_FILES_PER_DROP`, `MAX_TEXT_CHARACTERS`, `CLEANUP_INTERVAL_SECONDS`, `TOMBSTONE_RETENTION_SECONDS`
  - Security & Rate Limits: `JWT_SECRET`, `PASSWORD_PEPPER`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_API_KEY`, `RATE_LIMIT_*`, `UPLOAD_RATE_LIMIT_*`, `UNLOCK_RATE_LIMIT_*`
- **Browser Compatibility & Known Limitations:**
  - Verified in headless **Chromium, Firefox (`155.0`), and WebKit (`26.6`)** (`320px`–`3840px`); `AVIF` encoding activates only when supported by the browser Canvas encoder; large Image Converter batches without writable OPFS fall back to tab memory + split-ZIP archives. Physical iPhone Safari / Android device testing and multi-instance WS scaling are documented in [docs/n1-v2/KNOWN_LIMITATIONS.md](docs/n1-v2/KNOWN_LIMITATIONS.md).

---

## 🌐 Zero-Cost Production Deployment

Deploy the entire platform with **₹0 / $0 monthly cost** using **Vercel** + **Render** + **MongoDB Atlas**:

```
┌───────────────────────────────┐        ┌───────────────────────────────┐
│     Vercel (Free Tier)        │        │     Render.com (Free Tier)    │
│  Next.js 15 Frontend (@n1/web)│◄──────►│ Express API & WS (@n1/api)    │
│  https://n1-pi-eight.vercel.app│       │  https://n1-api.onrender.com  │
└───────────────────────────────┘        └───────────────┬───────────────┘
                                                         │
                                         ┌───────────────▼───────────────┐
                                         │  MongoDB Atlas (M0 Free Tier) │
                                         │   512 MB Free Cluster (No CC) │
                                         └───────────────────────────────┘
```

### Verified Live Production Endpoints:
- **Frontend App:** [https://n1-pi-eight.vercel.app](https://n1-pi-eight.vercel.app)
- **Backend API & WebSockets:** [https://n1-api.onrender.com](https://n1-api.onrender.com)
- **API Health Check:** [https://n1-api.onrender.com/health](https://n1-api.onrender.com/health)

*(For step-by-step zero-cost deployment instructions, see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)).*

---

## 📚 Documentation Index

### N1 2.0 Architecture & Phase Documentation (`docs/n1-v2/`)
- [AGENTS.md](AGENTS.md) & [docs/n1-v2/MASTER_DIRECTIVE.md](docs/n1-v2/MASTER_DIRECTIVE.md) — Permanent N1 2.0 engineering, adaptive 3D, and delivery standards.
- [docs/n1-v2/ROADMAP.md](docs/n1-v2/ROADMAP.md) — 20 development phases (`Phase 00`–`19`) and 22 finalized N1 2.0 features.
- [docs/n1-v2/ARCHITECTURE.md](docs/n1-v2/ARCHITECTURE.md) — Verified full-stack topology, routes, `32` tools, `27` shared UI primitives, and WebSocket protocols.
- [docs/n1-v2/DESIGN_SYSTEM.md](docs/n1-v2/DESIGN_SYSTEM.md), [docs/n1-v2/BRAND_ASSETS.md](docs/n1-v2/BRAND_ASSETS.md), [docs/n1-v2/GRAPHICS_ENGINE.md](docs/n1-v2/GRAPHICS_ENGINE.md), [docs/n1-v2/MOTION_SYSTEM.md](docs/n1-v2/MOTION_SYSTEM.md), [docs/n1-v2/APP_SHELL.md](docs/n1-v2/APP_SHELL.md), & [docs/n1-v2/RESPONSIVE_ARCHITECTURE.md](docs/n1-v2/RESPONSIVE_ARCHITECTURE.md) — Calibrated themes, SIL OFL 1.1 typography (`87.9 KB`), Adaptive 3D Spatial Core, 6-Mode Shell, & `320px–3840px` Responsive Architecture.
- [docs/n1-v2/IMPLEMENTATION_STATUS.md](docs/n1-v2/IMPLEMENTATION_STATUS.md) — Module status census, Phase 01–07 completions, and remaining backlog.
- [docs/n1-v2/PROCESSING_ENGINE.md](docs/n1-v2/PROCESSING_ENGINE.md), [docs/n1-v2/WORKER_ARCHITECTURE.md](docs/n1-v2/WORKER_ARCHITECTURE.md), [docs/n1-v2/TOOL_REGISTRY.md](docs/n1-v2/TOOL_REGISTRY.md), & [docs/n1-v2/PERFORMANCE_BENCHMARKS.md](docs/n1-v2/PERFORMANCE_BENCHMARKS.md) — Shared client processing engine, Web Worker pool lifecycle, `32`-tool / `36`-operation registry, and benchmark methodology.
- [docs/n1-v2/COMMAND_REGISTRY.md](docs/n1-v2/COMMAND_REGISTRY.md), [docs/n1-v2/WORKSPACE_ARCHITECTURE.md](docs/n1-v2/WORKSPACE_ARCHITECTURE.md), & [docs/n1-v2/DASHBOARD_CUSTOMIZATION.md](docs/n1-v2/DASHBOARD_CUSTOMIZATION.md) — Global Command Center typed registry, Multi-Tool Workspace tab/split architecture, and Customizable Dashboard & Collections persistence.
- [docs/n1-v2/FILE_INSPECTOR.md](docs/n1-v2/FILE_INSPECTOR.md), [docs/n1-v2/SMART_CLIPBOARD.md](docs/n1-v2/SMART_CLIPBOARD.md), [docs/n1-v2/TASK_MANAGER.md](docs/n1-v2/TASK_MANAGER.md), & [docs/n1-v2/ASSET_HANDOFFS.md](docs/n1-v2/ASSET_HANDOFFS.md) — N1 Lens inspector (`/inspect`), Smart Clipboard shelf, N1 Activity task manager, and typed `SharedAssetStore` handoffs across all `32` tools.
- [docs/n1-v2/PHASE_01_REPORT.md](docs/n1-v2/PHASE_01_REPORT.md) through [docs/n1-v2/PHASE_11_REPORT.md](docs/n1-v2/PHASE_11_REPORT.md) — Phase verification and delivery reports (including [DEVELOPER_STUDIO.md](docs/n1-v2/DEVELOPER_STUDIO.md), [PDF_STUDIO.md](docs/n1-v2/PDF_STUDIO.md), [IMAGE_STUDIO.md](docs/n1-v2/IMAGE_STUDIO.md), [IMAGE_CODEC_MATRIX.md](docs/n1-v2/IMAGE_CODEC_MATRIX.md), [IMAGE_EDIT_PIPELINE.md](docs/n1-v2/IMAGE_EDIT_PIPELINE.md), [IMAGE_PRIVACY.md](docs/n1-v2/IMAGE_PRIVACY.md), and [IMAGE_BENCHMARKS.md](docs/n1-v2/IMAGE_BENCHMARKS.md)).
- [docs/n1-v2/TEST_RESULTS.md](docs/n1-v2/TEST_RESULTS.md) — Test & verification index pointing to latest Phase 07 results plus historical Phase 01–06 logs.
- [docs/n1-v2/SECURITY.md](docs/n1-v2/SECURITY.md), [docs/n1-v2/KNOWN_LIMITATIONS.md](docs/n1-v2/KNOWN_LIMITATIONS.md), [docs/n1-v2/DECISIONS.md](docs/n1-v2/DECISIONS.md), and [CHANGELOG.md](CHANGELOG.md).

### Original Specifications
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) — Step-by-step free deployment blueprint for Vercel, Render, and MongoDB Atlas.
- [ARCHITECTURE.md](ARCHITECTURE.md) — System design, data flows, storage abstraction, and worker engine.
- [PRODUCT_SPEC.md](PRODUCT_SPEC.md) — Comprehensive product specifications, UI/UX requirements, and module rules.
- [SECURITY.md](SECURITY.md) — Threat model, defense-in-depth security, file validation, and cryptographic standards.
- [API_SPEC.md](API_SPEC.md) — REST API endpoints, schemas, parameters, and error envelopes.
- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) — Phased implementation plan, test coverage targets, and verification gates.

---

## 📄 License

This project is open-source under the **[MIT License](LICENSE)**. Built for absolute privacy, high performance, and zero platform exploitation.
