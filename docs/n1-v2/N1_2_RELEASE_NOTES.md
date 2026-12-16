# N1 2.0 Release Notes (Release Candidate on `n1-v2`)

N1 2.0 transforms the platform from four standalone tools into a unified, offline-capable creative, productivity, and ephemeral collaboration suite while preserving its strict zero-account, zero-cost architecture.

## Highlights
- **Redesigned Responsive Shell & Adaptive 3D Engine:** Precision Obsidian Dark & Warm Mineral Paper Light themes, lazy WebGL `N1 Spatial Core` with 5-tier adaptive quality + SVG fallback, collapsible desktop sidebar, and safe mobile bottom navigation across `320px–3840px`.
- **Six Local Processing Studios:** **Image** (non-destructive `EditRecipe`, permanent opaque redaction, target-KB compression, HEIC/AAE), **PDF** (PDF.js worker preview, merge/split ZIP, visual signatures, metadata scrub), **Developer** (JSON/YAML/TOML/XML/CSV, opaque-origin HTML/CSS/JS Sandbox, browser API Client, local SQLite WASM), **File** (batch rename, bomb-safe ZIP, duplicates, `AES-256-GCM` `N1ENC02`), **Local OCR** (Tesseract LSTM `eng`/`hin`/`tel`), and **Audio & Video** (Web Audio/WebCodecs/GIF/MP3/SRT-VTT).
- **N1 Flow Visual Automation (`/flow`):** Visual DAG canvas + mobile step editor connecting `23` local operations across `7` templates and `7` presets with zero auto-execution on import.
- **Workspace, Command Center & Services:** `Ctrl+K`/`Cmd+K` fuzzy launcher, split-screen Multi-Tool Workspace (`32/32` scoped tools), `N1 Lens` file inspector, RAM-only `N1 Clipboard`, and `N1 Activity` background queue.
- **Offline PWA, Session Recovery & Privacy Center (`/privacy`):** Installable manifest + Service Worker (`/sw.js`, excluding live/private APIs), optional worker pack downloads, opt-in sanitized recovery (`Restore Session` / `Start Fresh`), and genuine `navigator.storage.estimate()` inspection.
- **Cross-Pillar Integration & QR Pairing (`/pair`):** Short-lived QR + mutual-consent WebRTC data channel transfers + explicit Drop fallback and permission-checked Studio ↔ Drop ↔ Board ↔ Duel handoffs.
