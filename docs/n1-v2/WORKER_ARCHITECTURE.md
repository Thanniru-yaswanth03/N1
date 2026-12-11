# N1 2.0 Web Worker & Concurrency Architecture

> Describes how Web Workers, thumbnail previews, Before/After comparison rendering, and 3D WebGL scenes share CPU/memory cleanly in `@n1/web`. Measured worker & batch metrics live in [PHASE_05_REPORT.md](./PHASE_05_REPORT.md).

---

## 1. Shared Worker Pool (`worker-pool.ts` & `worker-protocol.ts`)

- **Lazy Spawn:** Workers are spawned only when a job actually executes (`Worker Init Time: Lazy (Idle)` at rest), preventing unnecessary startup allocations on lightweight routes.
- **Idle Teardown & Bounds:** `SharedWorkerPool` bounds active worker instances according to `AdaptiveJobScheduler` limits (`1` in Low-Memory Mode) and tears down idle workers after timeout inactivity.
- **Attempt Correlation & Cancellation:** Each task runs under a unique `attemptId` and linked `AbortSignal`. When a job transitions to `cancelling` / `cancelled`, timed-out or aborted worker tasks tear down affected workers cleanly and stale messages matching retired `attemptId` values are discarded by `ProcessingJobStore`.

---

## 2. Image Converter Integration (`apps/web/src/lib/image-converter/`)

- **`worker-pool.ts` (`ImageWorkerPool`):** Refactored atop `SharedWorkerPool` with shared pool helpers `getSharedImageWorkerPool()` and `disposeSharedImageWorkerPool()`.
- **`adapter.ts`:** Registers `image.batch.convert` and `archive.zip.build` `OperationAdapter` handlers on `processingEngine` (`2.0.0`).
- **`QueueList.tsx` Bounded Thumbnails:** Caps visible row thumbnail worker/decode extraction at `<= 2` concurrent tasks (`1` under `lowMemoryMode`) with LRU `blob:` URL eviction via `resourceLifecycle`.
- **`Modals.tsx` (`BeforeAfterModal`):** Shares `getSharedImageWorkerPool()` instead of spawning duplicate standalone decode pipelines and aborts active preview work cleanly on modal close or unmount via `AbortController`.
- **`download-manager.ts`:** `buildStreamingZipArchives` supports caller `AbortSignal` interruption during batch packaging and splits multi-part archives conservatively.

---

## 3. 3D Graphics Workload Coordination

`workload-coordinator.ts` tracks active heavy workloads submitted via `N1ProcessingEngine` (`media-intensive` / `memory-intensive`) so `GraphicsProvider` pauses or steps down continuous 3D WebGL scene updates (`N1SpatialCore`) cleanly without starving Web Worker media pipelines.
