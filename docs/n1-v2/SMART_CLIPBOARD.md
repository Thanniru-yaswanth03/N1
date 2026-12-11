# N1 Clipboard — Session-Only Smart Shelf (`apps/web/src/lib/clipboard/` & `ClipboardDrawer.tsx`)

> **Phase 07 Deliverable (`F07`):** Explicit, privacy-first local staging shelf connecting N1 utilities, N1 Lens, and multi-tool Workspace tabs without polling the system clipboard or writing private payloads to `localStorage`.

---

## 1. Architecture & Privacy Boundaries

- **Session RAM Singleton (`apps/web/src/lib/clipboard/clipboard-store.ts`):**
  - Holds up to `MAX_CLIPBOARD_ITEMS = 25` items and `MAX_CLIPBOARD_ASSET_BYTES = 120 MB` in browser session RAM only.
  - **Never reads the system clipboard in the background.** System clipboard imports run strictly from an explicit button click (`importFromSystemClipboard()`) and gracefully offer `+ Manual Paste` when Firefox/WebKit or blocked permissions deny `navigator.clipboard.readText()`.
  - **Zero `localStorage` persistence:** Private text, tokens, decoded outputs, and files are cleared automatically on tab close/reload and retained via `sharedAssetStore` reference counting while active.
- **Automatic Content Classification & Sensitivity Flagging (`sensitivity.ts` & `clipboard-store.ts`):**
  - Classifies staged payloads (`json`, `url`, `jwt`, `text`, `hash`, `file`, `image`) and flags likely sensitive secrets (`JWT`, `PEM` private keys, `Bearer`/API token prefixes, GPS coordinate metadata) with `isSensitive: true`.
  - Sensitive items render masked (`•••• (N chars hidden — click Reveal to inspect)`) by default, require explicit user reveal, and let users manually mark or unmark sensitivity at any time.
- **Typed Tool Handoffs:**
  - `ClipboardDrawer` filters items (`All`, `Text/Code`, `JSON`, `URLs`, `Files/Images`, `Hashes/Meta`), supports `Pin`, `Rename`, `Copy`, `Reveal`, and sends items directly to compatible registered `TOOL_REGISTRY` utilities in `/workspace` (`Open Tab →`) or to `/inspect` (`Inspect in Lens`) via `handoffStore`.
