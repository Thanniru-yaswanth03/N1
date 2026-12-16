# N1 Image Studio & Processing Benchmarks (Phase 08)

Last updated: `2026-12-16` (`n1-v2` / Phase 08)
Measurement Script: Real production Next.js bundle (`pnpm start:web` / `pnpm start:api`) executed in headless Chromium via `phase08_bench_audit.mjs` after the final Phase 08 source edit.

## 1. Realistic 12 MP Camera-Grade Batch Benchmarks

Fixtures: Distinct textured `4000×3000` (12.0 MP) sRGB JPEG images generated cleanly in Chromium (`401.8 KB` – `414.4 KB` encoded JPEG each).
Output format: **WebP (Q=88)** + real streaming `fflate` ZIP archive extraction verification (`unzipSync`).

| Workload | Scope & Settings | Import Time | Processing Time | Throughput | JS Heap Before -> After | Archive Output Verification |
| --- | --- | --- | --- | --- | --- | --- |
| **Workload A (`10 × 12 MP`)** | 10 images (`120 MP` total), native resolution `4000×3000` -> `WebP` (`concurrency=1`, Low-Memory Mode) | `1,384 ms` | `7,719 ms` | `1.30 img/s` (`15.55 MP/s`) | `27.6 MB` -> `27.6 MB` (`+0.0 MB` JS heap growth) | `1,673,846 B` ZIP; `10/10` `.webp` outputs with verified `RIFF` headers + `conversion-report.json` |
| **Workload B (`100 × 12 MP`)** | 100 images (`1,200 MP` / 1.2 Gigapixels total), `4000×3000` -> `1920px` long-edge `WebP` (`concurrency=1`, Low-Memory Mode) | `8,194 ms` | `27,213 ms` | `3.67 img/s` (`44.10 MP/s`) | `27.6 MB` -> `27.6 MB` (`+0.0 MB` JS heap growth) | `7,667,717 B` ZIP; `100/100` `.webp` outputs (`RIFF` sample verified) + `conversion-report.json` |

## 2. Memory Attribution Notes (Important)
- `performance.memory.usedJSHeapSize` measures the **V8 JavaScript heap only**. Browser native `ImageBitmap`, 2D Canvas backing stores, libheif WebAssembly linear memory, and native OS codec buffers reside outside the V8 JS heap and are reclaimed explicitly via `bitmap.close()`, `releaseWorkingCanvas()` (`width = height = 0`), and LRU object-URL revocation.
- Operating at `concurrency=1` with `MAX_CACHED_THUMBNAILS=96` (`> VIRTUAL_WINDOW=60`) prevented mid-render object-URL eviction (`0` `ERR_FILE_NOT_FOUND` console errors across `100 × 12 MP`), while holding JS heap completely flat (`27.6 MB`).

## 3. Historical Small-Image Smoke Baseline (Preserved)
Earlier Phase 05 synthetic `48×48` / `64×64` PNG throughput benchmarks remain preserved in [`PERFORMANCE_BENCHMARKS.md`](file:///c:/Users/batma/Desktop/VibeCode/PROJECT_N1/docs/n1-v2/PERFORMANCE_BENCHMARKS.md) strictly for historical regression tracking alongside these realistic `12 MP` measurements.
