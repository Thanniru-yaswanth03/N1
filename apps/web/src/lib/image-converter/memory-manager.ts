/**
 * Memory Management & Origin Private File System (OPFS) Temporary Storage.
 * Prevents loading hundreds of full-resolution converted images into JS heap simultaneously.
 */

const OPFS_ROOT_FOLDER = 'n1-image-converter-cache';

const activeObjectUrls = new Set<string>();

export function createTrackedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  activeObjectUrls.add(url);
  return url;
}

export function revokeTrackedObjectUrl(url?: string | null): void {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
  activeObjectUrls.delete(url);
}

export function revokeAllTrackedObjectUrls(): void {
  for (const url of activeObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  activeObjectUrls.clear();
}

export function getTrackedObjectUrlCount(): number {
  return activeObjectUrls.size;
}

export async function isOpfsWritable(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return false;
  }
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create: true });
    const testHandle = await dir.getFileHandle('.probe', { create: true });
    if (typeof testHandle.createWritable === 'function') {
      const writable = await testHandle.createWritable();
      await writable.close();
      await dir.removeEntry('.probe');
      return true;
    }
    await dir.removeEntry('.probe');
    return false;
  } catch {
    return false;
  }
}

async function getSessionDir(sessionId: string, create: boolean): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    const appDir = await root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create });
    return await appDir.getDirectoryHandle(sessionId, { create });
  } catch {
    return null;
  }
}

export async function writeBlobToOpfs(
  sessionId: string,
  key: string,
  blob: Blob
): Promise<boolean> {
  try {
    const dir = await getSessionDir(sessionId, true);
    if (!dir) return false;
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileHandle = await dir.getFileHandle(safeKey, { create: true });
    if (typeof fileHandle.createWritable !== 'function') return false;
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function readBlobFromOpfs(sessionId: string, key: string): Promise<Blob | null> {
  try {
    const dir = await getSessionDir(sessionId, false);
    if (!dir) return null;
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileHandle = await dir.getFileHandle(safeKey, { create: false });
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

export async function deleteOpfsEntry(sessionId: string, key: string): Promise<void> {
  try {
    const dir = await getSessionDir(sessionId, false);
    if (!dir) return;
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    await dir.removeEntry(safeKey);
  } catch {
    // ignore missing entry
  }
}

export async function cleanupOpfsSession(sessionId: string): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    const appDir = await root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create: false });
    await appDir.removeEntry(sessionId, { recursive: true });
  } catch {
    // ignore if never created
  }
}

/**
 * Generates a lightweight <= 96px thumbnail Blob URL for preview without caching full-resolution bitmaps.
 */
export async function createThumbnailUrl(file: File, maxDimension = 96): Promise<string | null> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  let bitmap: ImageBitmap | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
      resizeWidth: maxDimension,
      resizeQuality: 'low',
    });
    const ratio = Math.min(maxDimension / Math.max(1, bitmap.width), maxDimension / Math.max(1, bitmap.height), 1);
    const w = Math.max(1, Math.round(bitmap.width * ratio));
    const h = Math.max(1, Math.round(bitmap.height * ratio));
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>(resolve =>
      canvas!.toBlob(resolve, 'image/webp', 0.72)
    );
    if (!blob) return null;
    return createTrackedObjectUrl(blob);
  } catch {
    return null;
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

/**
 * Computes fast SHA-256 fingerprint using head+middle+tail chunks (or full file if <= 2MB) for duplicate detection.
 */
export async function computeFastFileFingerprint(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return `${file.size}-${file.lastModified}-${file.name.toLowerCase()}`;
  }
  try {
    let buffer: ArrayBuffer;
    if (file.size <= 2 * 1024 * 1024) {
      buffer = await file.arrayBuffer();
    } else {
      const sliceSize = 65536;
      const midStart = Math.max(0, Math.floor(file.size / 2) - sliceSize / 2);
      const tailStart = Math.max(0, file.size - sliceSize);
      const combined = new Blob([
        file.slice(0, sliceSize),
        file.slice(midStart, midStart + sliceSize),
        file.slice(tailStart, file.size),
        new TextEncoder().encode(`|${file.size}`),
      ]);
      buffer = await combined.arrayBuffer();
    }
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return `${file.size}-${file.lastModified}-${file.name.toLowerCase()}`;
  }
}
