# N1 2.0 Performance & Bundle Benchmarks (Methodology & Index)

> All exact measured route bundle, Web Vitals, batch conversion, cancellation, and cross-browser benchmark tables are recorded canonically in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md) to avoid metric duplication or divergence across documents.

---

## 1. Measurement Methodology

1. **Build Bundle Analysis:** Recorded from `pnpm build` (`Next.js 15.5.26` production compiler route output) after clean `.next` compilation, tracking shared First Load JS (`103 kB`) and individual route chunks.
2. **Cold vs Warm Network Navigation:** Measured in headless Playwright Chromium (`1440×900`) against local built production `@n1/web` (`start:web` on port `3000`) using Chrome DevTools Protocol (`Network.responseReceived` / `Network.loadingFinished`) and `PerformanceObserver` (`largest-contentful-paint` and non-input `layout-shift`):
   - **Cold runs** use an isolated fresh browser context per route (`waitUntil: 'networkidle'`).
   - **Warm runs** prime a shared context once and measure subsequent navigation with disk-cached JS (`jsTransferKb: 0`).
3. **Client Batch Processing & Memory Telemetry:** Measured interactively on `/tools/image-converter` with distinct generated PNG payloads (`PNG -> WebP`), tracking conversion wall time, ZIP generation time, `URL.createObjectURL` / `URL.revokeObjectURL` lifecycle counts, `performance.memory.usedJSHeapSize` *(Chromium main-thread V8 heap only — does not reflect separate Worker or native libheif WASM pages)*, mid-batch UI cancellation latency, and route-unmount cleanup with `0` console/page errors.

---

## 2. Benchmark Summary Pointers

- **Per-Tool Bundle Split Impact:** See Sections `3.A` and `3.B` of [PHASE_05_REPORT.md](./PHASE_05_REPORT.md) (`/tools/[slug]` reduced from `401 kB` -> `123 kB`, cold JS transfer reduced `-38.9%` to `-45.6%` across `/tools` and utility routes, CLS `<= 0.0544`).
- **Batch Processing & Cancellation Metrics:** See Section `3.C` of [PHASE_05_REPORT.md](./PHASE_05_REPORT.md) (`10` / `100` / `500` synthetic batches, ZIP packaging, LRU URL cleanup, and `316 ms` mid-batch cancellation).
- **Realistic 12 MP Camera Batch Benchmarks (`Phase 08`):** See **[IMAGE_BENCHMARKS.md](./IMAGE_BENCHMARKS.md)** & **[PHASE_08_REPORT.md](./PHASE_08_REPORT.md)** (`10 × 12 MP` in `7,719 ms` [`15.55 MP/s`] and `100 × 12 MP` in `27,213 ms` [`44.10 MP/s`], `+0.0 MB` JS heap growth, verified `fflate` ZIP extraction).
- **Multi-Page Mixed PDF Studio Benchmarks (`Phase 09`):** See **[PHASE_09_REPORT.md](./PHASE_09_REPORT.md)** & **[PDF_STUDIO.md](./PDF_STUDIO.md)** (`10p` mixed import `208 ms` / export `98 ms`; `100p` mixed import `223 ms` / export `231 ms`; `250p` import `212 ms` / export `334 ms`; `+0.0 MB` V8 JS heap growth).
- **Structured Data (`1 MB` & `10 MB`), Large Diff & `5,000`-Row SQLite WASM Benchmarks (`Phase 10`):** See **[PHASE_10_REPORT.md](./PHASE_10_REPORT.md)** & **[DEVELOPER_STUDIO.md](./DEVELOPER_STUDIO.md)** (`1 MB` JSON `13.6 ms`, `10 MB` JSON `69.7 ms`, `32,062`-line diff `1.0 ms`, `5,000`-row SQLite WASM create/insert/aggregate/export `61.6 ms`, `+0.0 MB` V8 JS heap growth).
