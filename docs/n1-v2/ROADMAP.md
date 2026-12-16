# N1 2.0 Master Roadmap — 20 Development Phases & 22 Selected Features

> **Status Discipline:** **Phases 00–13** (`Repository Audit`, `Remediation`, `Design System`, `Adaptive 3D`, `Portal & Shell`, `Processing Engine`, `Command Center, Multi-Tool Workspace & Dashboard`, `N1 Lens, Smart Clipboard & Background Task Manager`, `N1 Image Studio & SEC-10 Hardening`, `N1 PDF Studio`, `N1 Developer Studio`, `N1 File Studio`, `N1 Local OCR Studio`, `N1 Audio & Video Studio`) are complete on branch `n1-v2`. Phases **14–19** remain *planned architecture specifications*—none are advertised as shipped in production (`main`).
>
> **Authoritative Reconciled Schedule:** Updated in Phase 05 to match the finalized 20-phase / 22-feature plan while preserving every legacy security, backend, storage, Board, Duel, and Admin improvement item explicitly inside its matching phase (excluding paid S3/R2 storage infrastructure unless explicitly requested by the maintainer).

---

## 1. The 22 Selected N1 2.0 Features

| # | Feature Name | Authoritative Scope & Target Phase(s) |
|---|---|---|
| **1** | **Complete responsive UI/UX redesign** | Phases 02, 04, 18 (`320px–3840px` dual-theme design system, 6-mode adaptive shell, mobile bottom dock, collapsible desktop sidebar, final visual polish) |
| **2** | **Fix existing bugs and blank screens** | Phases 01, 05, 19 (Monorepo env routing, `CronParser`, `RegexTester`, `JpgToPdf`, Board sync, Duel cleanup, chunk error boundaries) |
| **3** | **Performance and memory optimization** | Phase 05 (Per-tool code splitting, bounded memory budgets, thumbnail/preview worker offload, streaming archive export, object URL / Worker cleanup) |
| **4** | **Global command palette** | Phase 06 (Expanded keyboard launcher connecting tool registry, Drop navigation, Board/Duel quick actions, recent/pinned shortcuts) |
| **5** | **Multi-tool workspace** | Phase 06 (Multi-tab / split-pane client studio switching preserving local session tool state cleanly) |
| **6** | **Universal File Inspector** | Phase 07 (Client-side format signature, container structure, metadata, magic-byte & safety inspection powered by Phase 05 asset/capability infrastructure) |
| **7** | **Smart Clipboard** | Phase 07 (Intelligent paste classification routing JSON, JWT, cron, URL, SVG, image blobs directly to compatible tools) |
| **8** | **Background Task Manager** | Phase 07 (Interactive queue drawer subscribed to Phase 05 `JobStore` / `JobScheduler` lifecycle, cancellation, progress & retries) |
| **9** | **Session recovery** | Phase 17 (Opt-in temporary IndexedDB/OPFS local workspace resume built cleanly atop Phase 05 `SharedAssetStore`) |
| **10** | **Offline PWA** | Phase 17 (Service-worker caching of static shell and client-side tool chunks without caching sensitive dynamic drops/rooms) |
| **11** | **Privacy Center** | Phase 17 (Unified disclosure dashboard, local cache inspection, storage usage & one-click local purge controls) |
| **12** | **Customizable dashboard** | Phase 06 (User-pinned Quick Studio modules, custom default view layouts, reorderable tool workspace tiles persisted locally) |
| **13** | **Upgrade Image Studio** | Phase 08 (Expanded browser-local batch crop/annotate/watermarks/color-profile tools atop Phase 05 engine) |
| **14** | **Build PDF Studio** | Phase 09 (Client-side multi-page PDF merge, split, page reorder, rotate, inspect & compress via Worker/`pdf-lib`) |
| **15** | **Expand Developer Studio** | Phase 10 (Structured JSON diff/path explorer, YAML/TOML converters, crypto/JWT verification helpers, schema tools) |
| **16** | **Build File Studio** | Phase 11 (Local archive inspection/packaging, batch rename, checksum verifier, line-ending/encoding normalization + Drop staging improvements) |
| **17** | **Local OCR** | Phase 12 (Isolated lazy-loaded client-side text extraction with explicit worker budgets & language-pack progress) |
| **18** | **N1 Flow visual automation builder** | Phase 14 (Composable node-graph pipeline chaining registered Phase 05 tool operations locally) |
| **19** | **Reusable workflows and presets** | Phase 15 (Save/export/import validated deterministic local preset JSON chains for N1 Flow & studios) |
| **20** | **Cross-pillar integrations** | Phase 16 ("Send to Drop", "Insert onto Study Board", and Duel code/challenge handoffs preserving zero server leakage) |
| **21** | **Audio and Video Studio** | Phase 13 (Isolated lazy-loaded local trimming, waveform inspect, audio extraction & frame capture via capable Web APIs/WASM) |
| **22** | **QR device pairing** | Phase 16 (Quick camera/QR cross-device handoff URLs linking Drop codes, Study Board invites, and local transfers) |

---

## 2. Authoritative 20-Phase Schedule (Phases 00–19)

| Phase | Authoritative Title | Scope & Preserved Legacy Engineering Tasks | Status |
|---|---|---|---|
| **Phase 00** | Repository audit, safety and GitHub baseline | Dedicated `n1-v2` branch, baseline tests/build, 16-viewport screenshot census, architecture/security registers | **COMPLETE** |
| **Phase 01** | Stability, security and existing bug remediation | `SEC-01`–`SEC-07`, monorepo `.env`, Markdown XSS, Regex worker, Cron/PDF fixes, Board responsive/sync, Duel token separation, Drop burn cleanup | **COMPLETE** |
| **Phase 02** | Premium visual identity and design system | Self-hosted WOFF2 fonts (`87.9 KB`), vector brand identity, Obsidian Dark / Mineral Paper Light semantic tokens, `27` shared UI primitives, motion tokens | **COMPLETE** |
| **Phase 03** | Adaptive 3D, motion and graphics engine | Lazy Three.js + R3F `N1SpatialCore`, `motion` `LazyMotion`, 5-tier quality controller with hysteresis, Worker coordination, SVG fallback | **COMPLETE** |
| **Phase 04** | Premium Portal and responsive application shell | 6-mode `ShellProvider`, collapsible desktop `AppSidebar`, keyboard/landscape-aware `MobileBottomNav`, Portal bidirectional sync, Tools Grid/List, Light/Dark `/admin` | **COMPLETE** |
| **Phase 05** | Performance, memory and shared processing infrastructure | Per-tool `ToolRunner` code splitting (`123 kB` `/tools/[slug]` First Load JS), typed tool/operation registry, shared processing engine/scheduler/worker-pool, resource budgets, local asset store, Image Converter migration, thumbnail/BeforeAfter/ZIP optimization, diagnostics UI & benchmarks (`PHASE_05_REPORT.md`); **also audited:** backend WS cleanup (`SEC-08`/`09`/`10` hardening tracked cleanly to Phase 19/16) | **COMPLETE** |
| **Phase 06** | Multi-tool workspace, customizable dashboard and global command palette | Typed extensible `CommandRegistry` + lazy `CommandCenterDialog` (`Ctrl+K`/`Cmd+K`, fuzzy/alias search, workspace targets), `/workspace` multi-tab & desktop split-screen container (`N1WorkspaceStore`, `useWorkspaceScopedState`, `isNarrowPane`, active-job close guard), `/dashboard` customizable workspace + `Collections` + unified Favorites/Recents (`PHASE_06_REPORT.md`) | **COMPLETE** |
| **Phase 07** | Universal File Inspector, Smart Clipboard and Background Task Manager | **N1 Lens** (`/inspect`, magic-byte detection, metadata/archive/AAE/PDF inspect, `1 MB` streaming SHA-256/SHA-512 Worker, safe previews/exports), **N1 Clipboard** (session-only `25`-item/`120 MB` shelf with JWT/PEM/API/GPS masking, zero `localStorage` leaks), **N1 Activity** (`ProcessingEngine` pause/retry/detachable tab jobs/ETA/downloads), **N1 Handoff Store**, and full `32 / 32` `useWorkspaceScopedState` coverage (`PHASE_07_REPORT.md`) | **COMPLETE** |
| **Phase 08** | Image Studio | Full browser-local **N1 Image Studio** (`/studio/image`) built atop `N1ProcessingEngine`, `SharedAssetStore`, and `ResourceBudget`, including non-destructive `EditRecipe` pipeline, crop/resize/adjustments/watermarks/permanent opaque redactions, `strip-all`/`strip-location` EXIF verification, target-KB binary-search compression, SVG XXE guard, pure-TS ICO/BMP encoding, `SHA-256`/`dHash` duplicate & palette tools, collages, `10×12 MP` & `100×12 MP` verified benchmarks, plus `SEC-10` Board participant-kick identity hardening & `SEC-08` query-token deprecation headers (`PHASE_08_REPORT.md`) | **COMPLETE** |
| **Phase 09** | PDF Studio | Full browser-local **N1 PDF Studio** (`/studio/pdf`) powered by lazy `pdfjs-dist` (`Apache-2.0`, self-hosted local worker) + existing `pdf-lib` (`MIT`): virtualized thumbnails, zoom/pan/fit viewer, merge/split/extract/reorder/rotate/blank-page organization, sanitized split-ZIP export, JPG/PNG/WebP/BMP/HEIC/SVG -> PDF (`A4`/`Letter`/`Fit`/`Custom`), PDF -> PNG/JPEG/WebP (`72–300 DPI`), embedded text extraction + scanned-page non-OCR disclosure, lossless vs opt-in raster compression, coordinate-mapped annotations/watermarks/page-numbers/headers-footers & visual signatures, encryption/JS/OpenAction/AcroForm/Sig safety scanner, metadata edit/strip, and 10p/100p/250p verified benchmarks (`PHASE_09_REPORT.md`) | **COMPLETE** |
| **Phase 10** | Developer Studio | Canonical `/studio/developer` (`Data Studio` JSON/YAML/TOML/XML/CSV/TS + XXE/formula guards, opaque-origin HTML/CSS/JS `Code Sandbox`, network-tagged browser `API Client` + safe cURL, isolated Worker `SQLite 3 WASM` via self-hosted `sql.js`, `Utilities` JWT unverified notice/Regex/Cron/Crypto/`.env` mask/Log Analyzer, and `Visualize & Git` sanitized Mermaid + gradients/colors/Git ref) (`PHASE_10_REPORT.md`) | **COMPLETE** |
| **Phase 11** | File Studio | Canonical `/studio/file` (`Batch Rename`, `Safe ZIP Archive Manager` with traversal/bomb guards, `Folder Analyzer`, `Exact SHA-256 Duplicates`, `Integrity & Binary Compare`, `Organization Planner`, `Text/BOM/Newline Utilities`, `Web Crypto AES-256-GCM + PBKDF2-SHA-256` file encryption, `FILE_STUDIO_TARGET` & `studio.file.*` adapters) (`PHASE_11_REPORT.md`); *preserved Drop API staging `tmp/`/disk sweep re-verification deferred to Phase 19* | **COMPLETE** |
| **Phase 12** | Local OCR Studio | Canonical `/studio/ocr` (`tesseract.js@7.0.0` self-hosted worker + SIMD/LSTM WASM cores, on-demand `eng`/`hin`/`tel` IndexedDB-cached packs, crop/rotate/grayscale/contrast/threshold preprocessing, embedded-first + sequential scanned PDF OCR, word bounding boxes, TXT/JSON/Searchable-PDF exports, `studio.ocr.*` adapters & `OCR_STUDIO_TARGET` Lens/Clipboard/Activity handoffs) (`PHASE_12_REPORT.md`) | **COMPLETE** |
| **Phase 13** | Audio and Video Studio | Canonical `/studio/media` (native Web Audio + WebCodecs + MediaRecorder + `mp4-muxer`/`webm-muxer`/`gifenc`/`@breezystack/lamejs`: WAV/MP3/WebM/MP4/GIF transcode, trim, normalize, fades, waveform, resolution/FPS/rotate, audio & frame extraction, mic/screen capture, SRT↔VTT subtitles, `studio.media.*` adapters & `MEDIA_STUDIO_TARGET` Lens/Clipboard/Activity/Image handoffs) (`PHASE_13_REPORT.md`) | **COMPLETE** |
| **Phase 14** | N1 Flow visual automation engine | Visual pipeline composer chaining Phase 05 registered tool operations locally | Planned |
| **Phase 15** | Reusable workflows and presets | Shareable, versioned preset recipes and validation for N1 Flow and studios | Planned |
| **Phase 16** | Cross-pillar integration and QR device pairing | `Tools ↔ Drop ↔ Board ↔ Duel` handoffs, QR device pairing; **preserved pillar work:** Quably Duel expanded question bank (removing synthetic `-dup`), Board template polish & spatial mini-map | Planned |
| **Phase 17** | Offline PWA, session recovery and Privacy Center | Opt-in workspace recovery atop `SharedAssetStore`, offline static/tool PWA shell, transparent Privacy Center & local data purge | Planned |
| **Phase 18** | Complete visual polish and responsive verification | Final Studio & Flow responsive sweep (`320px–3840px`), Study Board toolbar/canvas touch refinements, Dark/Light contrast verification | Planned |
| **Phase 19** | Security audit, exhaustive QA and production release | Final `SEC-08` hard-removal & `SEC-09` audit (stateless admin token revocation notes, query-token sunset cutoff), WebSocket memory/expiry tests, single-process scaling disclosure, release gate & `main` merge on owner approval | Planned |
