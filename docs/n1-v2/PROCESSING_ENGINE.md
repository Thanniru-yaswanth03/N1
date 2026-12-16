# N1 2.0 Shared Processing Engine (`apps/web/src/lib/processing/`)

> Central client-side orchestration backbone introduced in Phase 05 to coordinate job state, capability probes, memory budgets, Web Worker execution, asset storage, and UI graphics yielding across N1 utilities and upcoming Phase 08–15 studios. Verification evidence is recorded in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

---

## 1. Module Inventory (`apps/web/src/lib/processing/`)

| Module | Primary Exports & Responsibilities |
|---|---|
| `types.ts` | Shared types for `ProcessingJobRecord`, `ProcessingJobState`, `ProcessingPriority`, `SharedCapabilities`, `ResourcePreferences`, `AssetReference`, `FileAsset`, and `ProcessingDiagnosticsSnapshot`. |
| `errors.ts` | `ProcessingException` & `normalizeProcessingError` producing sanitized, non-sensitive error envelopes. |
| `capability-detector.ts` | `detectSharedCapabilities`, `resetCapabilitiesCacheForTest` — lazily probes Web Workers, WebAssembly, `OffscreenCanvas`, Canvas WebP/AVIF encode support, OPFS write capability, IndexedDB, Web Crypto, WebGL2, and `SharedArrayBuffer` / cross-origin isolation. |
| `resource-budget.ts` | `assessImageWorkload`, `computeRecommendedConcurrency`, `estimateDecodedRgbaBytes`, `getResourceClassLimit` — computes safe pixel/RGBA footprint bounds and per-device concurrency caps. |
| `lifecycle.ts` | `resourceLifecycle`, `createScopedResourceBucket` — centralized registry tracking `blob:` object URLs, decoded `ImageBitmap`s, timers, observers, and `AbortController`s with unmount revocation. |
| `asset-store.ts` | `sharedAssetStore` (`SharedAssetStore`) — reference-counted temporary local file/blob store (`retain`/`release`) backed by OPFS when writable, IndexedDB fallback, or bounded RAM, with stale orphan cleanup. |
| `job-store.ts` | `ProcessingJobStore`, `VALID_JOB_TRANSITIONS` — observable deterministic job state machine tracking `attemptId` per execution attempt to drop stale late completions after cancel or retry. |
| `scheduler.ts` | `AdaptiveJobScheduler` — priority queue (`foreground` before `normal` and `batch`), Low-Memory Mode (`concurrency = 1`), owner pause/resume, and inline fast-path support. |
| `worker-protocol.ts` & `worker-pool.ts` | `SharedWorkerPool` — typed Worker messaging envelope with request correlation, timeouts, idle worker culling, crash recovery, and abort handling (see [WORKER_ARCHITECTURE.md](./WORKER_ARCHITECTURE.md)). |
| `engine.ts` | `N1ProcessingEngine` (`processingEngine`) — top-level singleton coordinating registered `OperationAdapter`s (all `34` tool registry operations + Phase 08 `studio.image.*` adapters + Phase 09 `studio.pdf.*` adapters + Phase 10 `studio.dev.*` adapters), `workload-coordinator.ts` (yielding 3D WebGL work during heavy batches), preference persistence, and diagnostics subscribers. |

---

## 2. Live Diagnostics Surface

`ProcessingDiagnosticsPanel` (`apps/web/src/components/processing/ProcessingDiagnosticsPanel.tsx`) is lazy-loaded in `/design-system` under the **Spatial & 3D Quality** tab and exposes:
- Live counters: Active Workers, Queued Jobs, Active Jobs, Completed Jobs, Temp Assets, and Active `blob:` URLs.
- User controls: `Auto Resource Management`, `Low-Memory Mode`, Worker Concurrency slider (`1–4`), and **Clear Inactive Temporary Files**.
- Runtime capability badges and timing telemetry (`Worker Init Time`, `Last Job Duration`, `Estimated Asset Pool`, `Active Workloads`).
