# N1 Known Limitations (Updated Through Phase 06)

1. **Physical Device Hardware Coverage:** Headless browser verification now covers **Chromium**, **Firefox (`155.0`)**, and **WebKit (`26.6`)** across `320px–3840px` (`21` viewports + `125%–200%` zoom). Physical iPhone Safari / Android Chrome hardware testing (including genuine hardware GPU thermal throttling, pinch-zoom gestures, and physical virtual-keyboard viewport animations) remains unrun locally (`MobileBottomNav` keyboard detection uses `focusin`/`focusout` proxy in desktop/headless browsers).
2. **Render Free Tier Ephemeral Disk:** `render.yaml` sets `STORAGE_DRIVER=local` on Render's free web service. Container restarts or deploys clear `./storage/drops`; `S3StorageService` (`Cloudflare R2` / `Backblaze B2`) is declared in `env.ts` / `.env.example` and remains scheduled for Phase 17.
3. **Single-Process In-Memory WebSockets:** `/ws/board` and `/ws/duel` maintain room maps, admin roles, kick sets, and matchmaking queues inside one Node.js process (no Redis pub/sub adapter). Horizontal scaling across multiple API instances is unsupported until Phase 17/adapter work.
4. **Password Hashing Algorithm Discrepancy:** Current backend uses `bcryptjs` (`3.0.3`, 12 rounds), not `Argon2id` as historical marketing copy once claimed (`bcryptjs` accuracy preserved in UI/docs).
5. **Apple `.AAE` & Browser Codec Boundaries (`ImageConverterTool`):**
   - Standalone `.AAE` files contain no raster pixels (`1–5 KB` plist/JSON sidecars) and cannot synthesize photos without paired `.HEIC`/`.JPG` originals.
   - Opaque Apple Core Image / Portrait depth / HDR tone recipes cannot be deterministically reconstructed in pure JavaScript and are disclosed transparently.
   - Animated GIF/APNG/WebP inputs convert Frame 1 cleanly (`Animated · Frame 1`).
   - Output `AVIF` encoding is enabled only on browsers whose Canvas encoder empirically returns `image/avif`; large batches in browsers lacking writable OPFS fall back to RAM blobs (bounded by tab memory).
6. **Hardware Signal Boundaries in Safari / Privacy-Focused Browsers:** Browsers omitting `navigator.deviceMemory` or `navigator.connection.saveData` treat capability hints as incomplete and default conservatively to `High` on wide desktop WebGL2 or `Balanced` on narrower/touch viewports (`quality-controller.ts`), relying on observed frame-window hysteresis for adaptation.
7. **Deterministic Tool Guardrails (`RegexTesterTool` & `CronParserTool`):**
   - `RegexTesterTool` executes in a dedicated Web Worker bounded by a `500ms` timeout and `1,000`-match display cap to prevent catastrophic ReDoS tab freezes.
   - `CronParserTool` supports standard 5-field POSIX and 6-field (leading seconds) syntax with timezone/DST evaluation via `cron-parser`, intentionally rejecting Quartz/extended dialects (`?`, `L`, `W`, `#`, `@macros`) with explicit validation messages.
8. **Remaining Scheduled Hardening (`SEC-08`–`SEC-10`, Phases 05/08/16):**
   - Admin JWTs are stateless until expiration (`SEC-09`, server revocation table scheduled Phase 16).
   - Study Board kicks still identify participants via client-reported `clientId` (`SEC-10`, scheduled Phase 08).
   - Legacy URL query-parameter drop tokens (`?token=`) remain supported alongside header auth until Phase 05 deprecation.
9. **Test-Runner JSX Attribute Warning Note (`@n1/web` Vitest):** Running `phase02-design-system.test.ts` outside Next SWC (`vitest` / `esbuild`) logs one non-fatal React dev warning (`Received true for a non-boolean attribute jsx`) when components containing Next's `<style jsx>` render in isolation; production `next build` compiles `<style jsx>` natively with zero warnings.
10. **Phase 05 Benchmarking & SSR Boundaries (see [PHASE_05_REPORT.md](./PHASE_05_REPORT.md)):**
   - Root `package.json` `"test"` runs Vitest suites across workspace packages sequentially (`--workspace-concurrency=1`) to prevent Windows CPU starvation.
   - Automated Phase 05 batch benchmarks exercised synthetic `48×48` / `64×64` PNG batches (`10`, `100`, `500`), `128×128` cancellation, and E2E `IMG_1001.HEIC` conversion; large `10–100 × 12 MP` camera photography stress tests remain unrun in automated Chromium CI.
   - `performance.memory.usedJSHeapSize` telemetry tracks main-thread V8 JavaScript heap only, excluding separate Web Worker heaps and native `libheif` WASM memory allocations.
   - File-input media/PDF utilities load via `next/dynamic(..., { ssr: false })` inside `ToolRunner.tsx` so `<input type="file">` mounts only after client hydration attaches event handlers (route titles, breadcrumbs, descriptions, and metadata remain SSR-rendered).
11. **Phase 06 Multi-Tool Workspace & Preference Boundaries (see [PHASE_06_REPORT.md](./PHASE_06_REPORT.md)):**
   - Workspace open tabs, split-pane topology, and per-instance tool inputs reside strictly in session memory (`N1WorkspaceStore`) and reset on full browser reload/close; durable opt-in workspace crash recovery belongs to Phase 17.
   - Multi-tool unmount state preservation beyond the `6`-tab lightweight warm mount cache applies to the flagship utilities integrated with `useWorkspaceScopedState` (`JsonFormatterTool`, `WordCounterTool`, `PercentageCalculatorTool`, `RegexTesterTool`, `CronParserTool`, `MarkdownFormatterTool`, and `ImageConverterTool`).
   - Physical iOS/Android drag-to-reorder testing remains unrun locally (`DashboardShell` includes explicit keyboard/touch `↑`/`↓` reorder controls alongside HTML5 drag-and-drop).
