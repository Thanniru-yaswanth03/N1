# N1 Known Limitations (Updated Through Phase 02)

1. **Physical Device Testing:** Mobile tests (`320px–480px`, `768px`, `820px`, `667×375` & `844×390` landscape) and zoom checks ran in headless Chromium Playwright emulation rather than physical iOS Safari / Android Chrome hardware; native iOS virtual-keyboard viewport resize, pinch-zoom edge cases, and USB OTG folder pickers require real-device verification.
2. **Render Free Tier Ephemeral Disk:** `render.yaml` sets `STORAGE_DRIVER=local` on Render's free web service. Container restarts or deploys clear `./storage/drops`; `S3StorageService` (`Cloudflare R2` / `Backblaze B2`) is declared in `env.ts` / `.env.example` and remains scheduled for Phase 17.
3. **Single-Process In-Memory WebSockets:** `/ws/board` and `/ws/duel` maintain room maps, admin roles, kick sets, and matchmaking queues inside one Node.js process (no Redis pub/sub adapter). Horizontal scaling across multiple API instances is unsupported until Phase 17/adapter work.
4. **Password Hashing Algorithm Discrepancy:** Current backend uses `bcryptjs` (`3.0.3`, 12 rounds), not `Argon2id` as historical marketing copy once claimed (`bcryptjs` accuracy preserved in UI/docs).
5. **Apple `.AAE` & Browser Codec Boundaries (`ImageConverterTool`):**
   - Standalone `.AAE` files contain no raster pixels (`1–5 KB` plist/JSON sidecars) and cannot synthesize photos without paired `.HEIC`/`.JPG` originals.
   - Opaque Apple Core Image / Portrait depth / HDR tone recipes cannot be deterministically reconstructed in pure JavaScript and are disclosed transparently.
   - Animated GIF/APNG/WebP inputs convert Frame 1 cleanly (`Animated · Frame 1`).
   - Output `AVIF` encoding is enabled only on browsers whose Canvas encoder empirically returns `image/avif`; large batches in browsers lacking writable OPFS fall back to RAM blobs (bounded by tab memory).
6. **Adaptive 3D Engine Scheduled for Phase 03:** Phase 02 establishes CSS transform/opacity motion tokens, `prefers-reduced-motion` support, and static SVG architectural graphics; Three.js/R3F WebGL scenes and hardware-tier quality management (`Ultra`..`Reduced Motion`) begin in Phase 03.
7. **Deterministic Tool Guardrails (`RegexTesterTool` & `CronParserTool`):**
   - `RegexTesterTool` executes in a dedicated Web Worker bounded by a `500ms` timeout and `1,000`-match display cap to prevent catastrophic ReDoS tab freezes.
   - `CronParserTool` supports standard 5-field POSIX and 6-field (leading seconds) syntax with timezone/DST evaluation via `cron-parser`, intentionally rejecting Quartz/extended dialects (`?`, `L`, `W`, `#`, `@macros`) with explicit validation messages.
8. **Remaining Scheduled Hardening (`SEC-08`–`SEC-10`, Phases 05/08/16):**
   - Admin JWTs are stateless until expiration (`SEC-09`, server revocation table scheduled Phase 16).
   - Study Board kicks still identify participants via client-reported `clientId` (`SEC-10`, scheduled Phase 08).
   - Legacy URL query-parameter drop tokens (`?token=`) remain supported alongside header auth until Phase 05 deprecation.
9. **Test-Runner JSX Attribute Warning Note (`@n1/web` Vitest):** Running `phase02-design-system.test.ts` outside Next SWC (`vitest` / `esbuild`) logs one non-fatal React dev warning (`Received true for a non-boolean attribute jsx`) when components containing Next's `<style jsx>` are rendered in isolation; production `next build` compiles `<style jsx>` natively with zero warnings.

*(Phase 00/01 font-loading fallback and Light-mode Board/Duel/Tools contrast gaps are resolved in Phase 02.)*
