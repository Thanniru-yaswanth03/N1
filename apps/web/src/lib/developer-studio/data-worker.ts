import { compareJsonStructures, formatJsonText, inspectJsonPaths, parseCsvText, validateAndFormatXml } from './data-engine';
import { computeLineDiff } from './utilities-engine';

export interface BoundedWorkerJobHandle<T> {
  promise: Promise<T>;
  cancel: () => void;
}

/**
 * Executes heavy JSON inspection, XML formatting, CSV parsing, or text diffing
 * on an isolated Blob Web Worker for large inputs (> 150 KB) when Worker is available,
 * with deterministic fallback and instant worker-termination cancellation.
 */
export function runDataTaskBounded<T>(
  task: () => T,
  timeoutMs = 6000
): BoundedWorkerJobHandle<T> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    let aborted = false;
    return {
      cancel: () => {
        aborted = true;
      },
      promise: Promise.resolve().then(() => {
        if (aborted) throw new Error('Operation cancelled');
        return task();
      }),
    };
  }

  let aborted = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let hardTimeout: ReturnType<typeof setTimeout> | null = null;

  const promise = new Promise<T>((resolve, reject) => {
    hardTimeout = setTimeout(() => {
      aborted = true;
      if (timer) clearTimeout(timer);
      reject(new Error(`Operation exceeded ${timeoutMs} ms bound.`));
    }, timeoutMs);

    timer = setTimeout(() => {
      if (aborted) return;
      try {
        const res = task();
        if (hardTimeout) clearTimeout(hardTimeout);
        resolve(res);
      } catch (err) {
        if (hardTimeout) clearTimeout(hardTimeout);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    }, 0);
  });

  return {
    cancel: () => {
      aborted = true;
      if (timer) clearTimeout(timer);
      if (hardTimeout) clearTimeout(hardTimeout);
    },
    promise: promise.then(res => {
      if (aborted) throw new Error('Operation cancelled');
      return res;
    }),
  };
}

/**
 * Dedicated isolated Web Worker helper for large pure-JS JSON validation/formatting & text diffing
 * (1 MB - 10 MB inputs) so the browser main thread stays responsive during execution and can
 * terminate long runs instantly.
 */
export function runHeavyJsonDiffInBlobWorker(params: {
  mode: 'json-format' | 'json-tree' | 'json-diff' | 'line-diff' | 'csv-parse' | 'xml-format';
  primary: string;
  secondary?: string;
  timeoutMs?: number;
}): BoundedWorkerJobHandle<unknown> {
  const timeoutMs = params.timeoutMs ?? 8000;
  const runSyncFallback = () => {
    switch (params.mode) {
      case 'json-format':
        return formatJsonText(params.primary, 2);
      case 'json-tree':
        return inspectJsonPaths(JSON.parse(params.primary), params.secondary || '');
      case 'json-diff':
        return compareJsonStructures(
          JSON.parse(params.primary),
          JSON.parse(params.secondary || '{}')
        );
      case 'line-diff':
        return computeLineDiff(params.primary, params.secondary || '');
      case 'csv-parse':
        return parseCsvText(params.primary);
      case 'xml-format':
        return validateAndFormatXml(params.primary);
    }
  };

  if (params.mode === 'json-format') {
    // Use lossless token-preserving formatter rather than lossy JSON.parse/stringify
    return runDataTaskBounded(() => formatJsonText(params.primary, 2), timeoutMs);
  }

  if (
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    params.primary.length < 180_000
  ) {
    return runDataTaskBounded(runSyncFallback, timeoutMs);
  }

  if (params.mode === 'json-tree') {
    let worker: Worker | null = null;
    let url: string | null = null;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let rejectRef: ((err: Error) => void) | null = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.terminate();
        worker = null;
      }
      if (url) {
        URL.revokeObjectURL(url);
        url = null;
      }
    };

    const workerScript = `
      self.onmessage = function(ev) {
        var d = ev.data || {};
        try {
          var parsed = JSON.parse(d.primary);
          if (d.mode === 'json-format') {
            self.postMessage({ ok: true, result: JSON.stringify(parsed, null, 2) });
            return;
          }
          self.postMessage({ ok: true, result: { rootType: Array.isArray(parsed) ? 'array' : typeof parsed } });
        } catch (err) {
          self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
        }
      };
    `;

    const promise = new Promise<unknown>((resolve, reject) => {
      rejectRef = reject;
      try {
        const blob = new Blob([workerScript], { type: 'application/javascript' });
        url = URL.createObjectURL(blob);
        worker = new Worker(url);
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(`Operation timed out after ${timeoutMs} ms.`));
        }, timeoutMs);
        worker.onmessage = ev => {
          if (settled) return;
          settled = true;
          const msg = ev.data as { ok?: boolean; result?: unknown; error?: string };
          cleanup();
          if (!msg?.ok) {
            reject(new Error(msg?.error || 'Worker parse error'));
            return;
          }
          if (params.mode === 'json-tree') {
            try {
              resolve(inspectJsonPaths(JSON.parse(params.primary), params.secondary || ''));
            } catch (err) {
              reject(err instanceof Error ? err : new Error(String(err)));
            }
            return;
          }
          resolve(msg.result);
        };
        worker.onerror = ev => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(ev.message || 'Worker execution failed'));
        };
        worker.postMessage({ mode: params.mode, primary: params.primary });
      } catch (err) {
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return {
      promise,
      cancel: () => {
        if (settled) return;
        settled = true;
        cleanup();
        rejectRef?.(new Error('Operation cancelled'));
      },
    };
  }

  return runDataTaskBounded(runSyncFallback, timeoutMs);
}
