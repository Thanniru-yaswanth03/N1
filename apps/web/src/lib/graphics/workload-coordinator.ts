/**
 * Shared Computational Workload Coordinator (Phase 03 -> Phase 05 Processing Engine Contract).
 * Active client-side batch tools (Image Converter, future OCR/PDF/Media Studios) acquire a handle
 * so decorative 3D/shader loops automatically yield CPU/GPU frame budget without aborting real work.
 */

type WorkloadListener = (activeIds: readonly string[]) => void;

const activeWorkloads = new Set<string>();
const listeners = new Set<WorkloadListener>();

function emitWorkloadChange() {
  const snapshot = Array.from(activeWorkloads);
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Isolate listener errors
    }
  }
}

export function setHeavyWorkload(sourceId: string, active: boolean): void {
  const cleanId = sourceId.trim();
  if (!cleanId) return;

  if (active) {
    if (activeWorkloads.has(cleanId)) return;
    activeWorkloads.add(cleanId);
    emitWorkloadChange();
  } else {
    if (!activeWorkloads.has(cleanId)) return;
    activeWorkloads.delete(cleanId);
    emitWorkloadChange();
  }
}

export function acquireHeavyWorkload(sourceId: string): () => void {
  setHeavyWorkload(sourceId, true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    setHeavyWorkload(sourceId, false);
  };
}

export function isHeavyWorkloadActive(): boolean {
  return activeWorkloads.size > 0;
}

export function getActiveWorkloadIds(): string[] {
  return Array.from(activeWorkloads);
}

export function subscribeHeavyWorkloads(listener: WorkloadListener): () => void {
  listeners.add(listener);
  listener(Array.from(activeWorkloads));
  return () => {
    listeners.delete(listener);
  };
}

export function clearAllWorkloadsForTest(): void {
  activeWorkloads.clear();
  emitWorkloadChange();
}
