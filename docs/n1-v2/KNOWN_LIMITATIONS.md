# N1 Known Limitations (Baseline Phase 00 Honest Disclosure)

1. **Physical Device Testing:** Mobile tests (`320px–480px`, `768px`, `820px`, landscape) ran in Chromium Playwright emulation rather than physical iOS Safari / Android Chrome hardware; Safari virtual-keyboard viewport behavior, pinch-zoom edge cases, and USB OTG folder pickers require real-device verification.
2. **Render Free Tier Ephemeral Disk:** `render.yaml` sets `STORAGE_DRIVER=local` on Render's free web service. Container restarts or deploys clear `./storage/drops`; `S3StorageService` (`Cloudflare R2` / `Backblaze B2`) is declared in `env.ts` / `.env.example` but **not yet implemented** (planned Phase 17).
3. **Single-Process In-Memory WebSockets:** `/ws/board` and `/ws/duel` maintain room maps, admin roles, kick sets, and matchmaking queues inside one Node.js process (no Redis pub/sub adapter). Horizontal scaling across multiple API instances is unsupported until Phase 17/post-v2 adapter work.
4. **Password Hashing Algorithm Discrepancy:** Current backend uses `bcryptjs` (`3.0.3`, 12 rounds), not `Argon2id` as older marketing text claimed.
5. **Apple `.AAE` & Browser Codec Boundaries (`ImageConverterTool`):**
   - Standalone `.AAE` files contain no raster pixels (`1–5 KB` plist/JSON sidecars) and cannot synthesize photos without paired `.HEIC`/`.JPG` originals.
   - Opaque Apple Core Image / Portrait depth / HDR tone recipes cannot be deterministically reconstructed in pure JavaScript and are disclosed transparently.
   - Animated GIF/APNG/WebP inputs convert Frame 1 cleanly (`Animated · Frame 1`).
   - Output `AVIF` encoding is enabled only on browsers whose Canvas encoder empirically returns `image/avif`; large batches in browsers lacking writable OPFS fall back to RAM blobs (bounded by tab memory).
6. **Zero 3D/WebGL Runtime in Current Build:** N1 v1.x ships no Three.js/R3F/Motion runtime; Adaptive 3D/Motion features begin in Phase 03.
7. **Bundle Font Assets Missing:** Custom font tokens (`Inter`, `Satoshi`, `JetBrains Mono`) are referenced in CSS without bundled font files, falling back to OS fonts until Phase 02.
8. **Static Image/Text Tool Fidelity:** `RegexTesterTool`, `CronParserTool`, `MarkdownFormatterTool`, `JpgToPdfTool`, and `exportBoardAsSvg` have verified Phase 00 defects queued for Phase 01 & Phases 11–12.
