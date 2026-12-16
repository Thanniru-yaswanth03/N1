# N1 Activity — Global Background Task & Resource Manager (`apps/web/src/lib/activity/` & `ActivityDrawer.tsx`)

> **Phase 07 Deliverable (`F08`):** Application-wide task console subscribed directly to the Phase 05 `N1ProcessingEngine` / `ProcessingJobStore` source of truth.

---

## 1. Engine Upgrades & Real Lifecycle Controls (`apps/web/src/lib/processing/`)

- **Authoritative Telemetry & Filter States (`activity-manager.ts` & `ActivityDrawer.tsx`):**
  - Subscribes reactively via `useProcessingJobs()` to live counts (`Running`, `Queued`, `Done`, `Failed`, `Stop` / canceled), live `SharedAssetStore` active asset count & bytes, active Object URLs, Low-Memory Mode state, and Worker pool concurrency.
- **Honest Capability-Gated Controls (`types.ts`, `job-store.ts`, `scheduler.ts`, `engine.ts`):**
  - **Cancel:** Aborts any running or queued job via its real `AbortController`.
  - **Cooperative Pause / Resume:** Displayed and permitted **only** when the registered tool operation explicitly declares `supportsPause: true` and awaits `OperationExecutionContext.waitIfPaused()` at safe boundaries. Operations without pause support render no fake pause button.
  - **Retry:** Re-enqueues failed/canceled operations declaring `supportsRetry: true` under a fresh `attemptId` (`retryCount + 1`) so stale worker results are rejected cleanly.
  - **Detachable Tab Background Execution (`detachOwnerJobs`):** When closing an active processing tab in `/workspace`, `WorkspaceShell` allows **"Continue in Background & Close"** when all running/queued jobs have `supportsDetach: true` (`image.batch.convert`, `archive.zip.build`), reassigning ownership to `'detached:activity'` instead of killing active conversion batches.
  - **ETA & Toast Notifications:** Calculates `estimatedRemainingMs` from actual completed units/elapsed duration and emits deduplicated transition toasts inside `GlobalServicesShell.tsx`.
  - **Post-Job Actions:** Exposes real output `Download` (`Blob`/ZIP), `+ Shelf` (N1 Clipboard), `Inspect Output` (N1 Lens `/inspect`), `Open Origin`, expandable technical error details, `Dismiss`, `Clear Finished History`, and `Clean Temp Assets` (`sharedAssetStore` cleanup).
- **Honest Session Scope Disclosure:** Tasks continue across tab switches and route navigation inside the open N1 browser window; full browser-restart/crash persistence belongs to **Phase 17**.
