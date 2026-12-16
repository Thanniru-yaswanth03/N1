# N1 2.0 — Developer Studio Architecture & Security (`apps/web/src/lib/developer-studio/`)

- **Canonical Route:** [`/studio/developer`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/apps/web/src/app/studio/developer/page.tsx) (lazy-loaded `DeveloperStudioRouteClient.tsx` via `next/dynamic` `{ ssr: false }`)
- **Bundle Footprint:** Route size `2.02 kB` (`107 kB` First Load JS; `105 kB` shared JS); `mermaid` and `sql.js` WASM load strictly on demand.

---

## 1. Module Architecture & Capabilities

1. **Data Studio (`data-engine.ts`, `data-worker.ts`, `DataStudioPanel.tsx`):**
   - JSON formatting, minification, line/column syntax diagnostics, searchable JSONPath tree (`<= 2,500` rendered nodes), structural JSON comparison (`added`/`removed`/`changed`/`type-changed`), and JSON -> TypeScript `interface` generation.
   - JSON <-> YAML via `js-yaml@5.6.0` (`MIT`) pinned strictly to `yaml.CORE_SCHEMA` (blocks unsafe custom JS tags).
   - JSON <-> TOML via `smol-toml@1.9.1` (`BSD-3-Clause`).
   - CSV auto-delimiter detection (`,`, `;`, `\t`, `|`), RFC-4180 parser, column filter, CSV <-> JSON, and default spreadsheet formula-injection protection (`=`, `+`, `-`, `@`, `\t`, `\r` neutralization).
   - Pure-TS XML formatter & validator explicitly rejecting `<!DOCTYPE` / `<!ENTITY` declarations to block XXE/billion-laughs vectors.
   - Bounded `12M` character ceiling and isolated Blob Web Worker offload (`runHeavyJsonDiffInBlobWorker`) for large JSON payloads (`> 180 KB`).

2. **Code Sandbox (`playground-sandbox.ts`, `CodePlaygroundPanel.tsx`):**
   - Independent HTML, CSS, and JavaScript syntax-highlighted editors (`CodeEditorSurface.tsx`).
   - Executes inside `<iframe sandbox="allow-scripts">` (opaque `null` origin without `allow-same-origin`, `allow-top-navigation`, `allow-popups`, `allow-forms`, or `allow-downloads`) paired with injected CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none';`).
   - Strictly validates `window` `postMessage` events (`event.origin === 'null'`, exact per-run `runId`, whitelisted channel/schema), supports live/manual preview, `390px`/`768px`/`100%` widths, `Stop / Unmount`, timeout watchdog, and standalone `.html` export.

3. **API Client (`api-client.ts`, `ApiStudioPanel.tsx`):**
   - Visibly tagged **Network-Dependent Client** (browser-direct `fetch`, zero proxy bypass).
   - Supports `GET`/`POST`/`PUT`/`PATCH`/`DELETE`/`HEAD`/`OPTIONS`, query param builder, custom headers (warns and skips forbidden browser Fetch headers like `Cookie`, `Origin`, `Host`, `Sec-*`), JSON/Text/Form bodies, ephemeral RAM-only Bearer/Basic Auth (never written to `localStorage`/history), AbortController cancellation & timeout, CORS failure explanation, and non-executing cURL import/export (secrets redacted). Requires explicit user confirmation on destructive methods or newly imported cURL drafts.

4. **SQLite WASM Studio (`sqlite-client.ts`, `SqliteStudioPanel.tsx`):**
   - Self-hosted `/workers/worker.sql-wasm.js` + `/workers/sql-wasm.wasm` (`sql.js@1.17.0`, `MIT`, zero CDN fetches).
   - Header validation (`SQLite format 3\0`), `50 MB` import cap, `load_extension()` block, `2,500`-row UI result cap, `8,000 ms` timeout with `worker.terminate()` cancellation/reset, table/view/column/row-count inspection, CSV (formula-safe), JSON, and binary `.sqlite` export.

5. **Developer Utilities & Visualization (`utilities-engine.ts`, `visualization-engine.ts`, `UtilitiesAndVizPanels.tsx`):**
   - JWT inspector with mandatory `UNVERIFIED DECODING ONLY: Signature NOT verified` warning (applied identically in `JwtDecoderTool.tsx`).
   - Reused `RegexTesterTool` (Web Worker bounded execution) and `CronParserTool` (`cron-parser` + timezone/DST).
   - UTF-8/Base64/URL/HEX/Unicode transforms, Web Crypto password generator (rejection sampling), UUID v4, Unix timestamp, SubtleCrypto SHA-256/SHA-512, `diff@9.0.0` (`BSD-3-Clause`) line diff, `.env` diff with default secret masking, and structured NDJSON/plaintext log analyzer.
   - Lazy-loaded Mermaid (`mermaid@12.4.1`, `MIT`, `securityLevel: 'strict'`, `htmlLabels: false`) + `DOMPurify` + SVG sanitization, CSS Gradient Builder, Color/WCAG Contrast & Palette tool, and copy-only Git cheat sheet.

---

## 2. Known Security & Dialect Boundaries

- Tight synchronous JS infinite loops (`while(true){}`) inside `<iframe sandbox="allow-scripts">` share the browser tab's renderer event loop; stopping clears/unmounts completed or async sandboxes cleanly.
- SQLite Studio supports SQLite 3 WASM syntax (not MySQL/PostgreSQL extensions) and keeps mutations in memory until exported as `.sqlite`.
- JWT Decoder inspects headers/claims locally without signature verification keys.
