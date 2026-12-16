import type { BrowserCapabilitiesSnapshot } from './types';

let cachedSnapshot: BrowserCapabilitiesSnapshot | null = null;
let pendingProbe: Promise<BrowserCapabilitiesSnapshot> | null = null;

async function probeEncoder(mimeType: string): Promise<boolean> {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(2, 2);
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#6d5ef6';
        ctx.fillRect(0, 0, 2, 2);
        const b = await c.convertToBlob({ type: mimeType, quality: 0.8 });
        return Boolean(b && b.type.toLowerCase() === mimeType.toLowerCase());
      }
    }
  } catch {
    // Fall back to DOM canvas probe
  }

  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#6d5ef6';
    ctx.fillRect(0, 0, 2, 2);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, mimeType, 0.8));
    canvas.width = 0;
    canvas.height = 0;
    return Boolean(blob && blob.type.toLowerCase() === mimeType.toLowerCase());
  } catch {
    return false;
  }
}

async function probeOpfsWritable(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return false;
  }
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('n1-capability-probe', { create: true });
    const handle = await dir.getFileHandle('.write-check', { create: true });
    const ok = typeof handle.createWritable === 'function';
    if (ok) {
      const w = await handle.createWritable();
      await w.close();
    }
    await dir.removeEntry('.write-check').catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

function probeWebGl(): { webGl: boolean; webGl2: boolean } {
  if (typeof document === 'undefined') return { webGl: false, webGl2: false };
  try {
    const c = document.createElement('canvas');
    const webGl2 = Boolean(c.getContext('webgl2'));
    const webGl = webGl2 || Boolean(c.getContext('webgl'));
    return { webGl, webGl2 };
  } catch {
    return { webGl: false, webGl2: false };
  }
}

function probeTransferableStreams(): boolean {
  if (typeof ReadableStream === 'undefined' || typeof MessageChannel === 'undefined') {
    return false;
  }
  try {
    const stream = new ReadableStream({ start(c) { c.close(); } });
    const mc = new MessageChannel();
    mc.port1.postMessage(stream, [stream as unknown as Transferable]);
    mc.port1.close();
    mc.port2.close();
    return true;
  } catch {
    return false;
  }
}

export async function detectSharedCapabilities(
  forceRefresh = false
): Promise<BrowserCapabilitiesSnapshot> {
  if (cachedSnapshot && !forceRefresh) return cachedSnapshot;
  if (pendingProbe && !forceRefresh) return pendingProbe;

  pendingProbe = (async () => {
    const [jpg, png, webp, avif, opfsWritable] = await Promise.all([
      probeEncoder('image/jpeg'),
      probeEncoder('image/png'),
      probeEncoder('image/webp'),
      probeEncoder('image/avif'),
      probeOpfsWritable(),
    ]);

    let storageEstimate: BrowserCapabilitiesSnapshot['storageEstimate'] = { supported: false };
    if (typeof navigator !== 'undefined' && typeof navigator.storage?.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        storageEstimate = {
          supported: true,
          usageBytes: typeof est.usage === 'number' ? est.usage : undefined,
          quotaBytes: typeof est.quota === 'number' ? est.quota : undefined,
        };
      } catch {
        storageEstimate = { supported: false };
      }
    }

    const { webGl, webGl2 } = probeWebGl();
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;

    const snapshot: BrowserCapabilitiesSnapshot = {
      webWorker: typeof Worker !== 'undefined',
      wasm: typeof WebAssembly !== 'undefined',
      offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
      createImageBitmap: typeof createImageBitmap !== 'undefined',
      indexedDb: typeof indexedDB !== 'undefined',
      opfs: typeof navigator !== 'undefined' && Boolean(navigator.storage?.getDirectory),
      opfsWritable,
      fileSystemAccess:
        typeof window !== 'undefined' &&
        typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function',
      writableStream: typeof WritableStream !== 'undefined',
      transferableStream: probeTransferableStreams(),
      webCrypto: typeof crypto !== 'undefined' && Boolean(crypto.subtle),
      webGl,
      webGl2,
      sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
      crossOriginIsolated: typeof globalThis !== 'undefined' && Boolean(globalThis.crossOriginIsolated),
      storageEstimate,
      canvasEncoders: { jpg, png, webp, avif },
      hardwareConcurrency: nav?.hardwareConcurrency,
      deviceMemoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : undefined,
      probedAt: Date.now(),
    };

    cachedSnapshot = snapshot;
    pendingProbe = null;
    return snapshot;
  })();

  return pendingProbe;
}

export function getCachedCapabilities(): BrowserCapabilitiesSnapshot | null {
  return cachedSnapshot;
}

export function resetCapabilitiesCacheForTest(): void {
  cachedSnapshot = null;
  pendingProbe = null;
}
