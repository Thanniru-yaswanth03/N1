# N1 Known Limitations (Updated Through Phase 01)

1. **Physical Device Testing:** Mobile tests (`320px–480px`, `768px`, `820px`, `667×375` & `844×390` landscape) ran in Chromium Playwright emulation rather than physical iOS Safari / Android Chrome hardware; Safari virtual-keyboard viewport behavior, pinch-zoom edge cases, and USB OTG folder pickers require real-device verification.
2. **Render Free Tier Ephemeral Disk:** `render.yaml` sets `STORAGE_DRIVER=local` on Render's free web service. Container restarts or deploys clear `./storage/drops`; `S3StorageService` (`Cloudflare R2` / `Backblaze B2`) is declared in `env.ts` / `.env.example` and remains scheduled for Phase 17.
3. **Single-Process In-Memory WebSockets:** `/ws/board` and `/ws/duel` maintain room maps, admin roles, kick sets, and matchmaking queues inside one Node.js process (no Redis pub/sub adapter). Horizontal scaling across multiple API instances is unsupported until Phase 17/adapter work.
4. **Password Hashing Algorithm Discrepancy:** Current backend uses `bcryptjs` (`3.0.3`, 12 rounds), not `Argon2id` as older pre-Phase 00 marketing copy claimed (`bcryptjs` honesty preserved in current docs/UI).
5. **Apple `.AAE` & Browser Codec Boundaries (`ImageConverterTool`):**
   - Standalone `.AAE` files contain no raster pixels (`1–5 KB` plist/JSON sidecars) and cannot synthesize photos without paired `.HEIC`/`.JPG` originals.
   - Opaque Apple Core Image / Portrait depth / HDR tone recipes cannot be deterministically reconstructed in pure JavaScript and are disclosed transparently.
   - Animated GIF/APNG/WebP inputs convert Frame 1 cleanly (`Animated · Frame 1`).
   - Output `AVIF` encoding is enabled only on browsers whose Canvas encoder empirically returns `image/avif`; large batches in browsers lacking writable OPFS fall back to RAM blobs (bounded by tab memory).
6. **Zero 3D/WebGL Runtime in Current Build:** N1 v1.x / Phase 01 ships no Three.js/R3F/Motion runtime; Adaptive 3D/Motion features begin in Phase 03.
7. **Bundle Font Assets Missing (`Phase 02`):** Custom font tokens (`Inter`, `Satoshi`, `JetBrains Mono`) still fall back to OS fonts until Phase 02 self-hosted font packaging.
8. **Light/Dark Visual Contrast on Specialized Canvases (`Phase 02`):** Functional layouts and overflow fixes (`320px–3840px`) pass across both themes, but `/board/[code]`, `/duel/[code]`, and selected utility inputs (`CronParserTool`) retain hardcoded dark-first Tailwind colors (`bg-[#...]`, `text-purple-300`) scheduled for semantic token migration in Phase 02.
9. **Deterministic Tool Guardrails (`RegexTesterTool` & `CronParserTool`):**
   - `RegexTesterTool` executes in a dedicated Web Worker bounded by a `500ms` timeout and `1,000`-match display cap to prevent catastrophic ReDoS tab freezes.
   - `CronParserTool` supports standard 5-field POSIX and 6-field (leading seconds) syntax with timezone/DST evaluation via `cron-parser`, intentionally rejecting Quartz/extended dialects (`?`, `L`, `W`, `#`, `@macros`) with explicit validation messages.
10. **Remaining Security Enhancements (`SEC-08`, `SEC-09`, `SEC-10`):**
    - Admin JWTs are stateless until expiration (`SEC-09`, server revocation table scheduled Phase 16).
    - Study Board kicks still identify participants via client-reported `clientId` (`SEC-10`, scheduled Phase 08).
    - Legacy URL query-parameter drop tokens (`?token=`) remain supported alongside header auth until Phase 05 deprecation.
