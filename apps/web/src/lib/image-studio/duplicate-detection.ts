import { computeStreamingChecksums } from '../inspection/hash-stream';
import {
  createWorkingCanvas,
  decodeStudioSourceToBitmap,
  getWorking2DContext,
  releaseWorkingCanvas,
} from './render-pipeline';
import type {
  DuplicateGroupResult,
  ImageAsset,
  SimilarityGroupResult,
} from './types';

export const SIMILARITY_DISCLAIMER =
  'Visual similarity uses a 64-bit grayscale difference hash (dHash) over 9×8 downsampled thumbnails. It finds visually alike recompressed/resized copies, is not an exact binary duplicate check, and does not represent a calibrated probability.';

/**
 * Pure grayscale 64-bit Difference Hash (dHash) over an arbitrary 9x8 pixel array.
 * Deterministic and fast across Node tests and Browser Workers without DOM canvas requirements.
 */
export function computeDHashFrom9x8Luma(luma72: ArrayLike<number>): string {
  if (luma72.length < 72) {
    throw new Error('dHash requires at least 72 luma samples (9×8 grid).');
  }
  let hi = 0;
  let lo = 0;
  let bitIdx = 0;
  for (let y = 0; y < 8; y++) {
    const rowOffset = y * 9;
    for (let x = 0; x < 8; x++) {
      const bit = luma72[rowOffset + x]! < luma72[rowOffset + x + 1]! ? 1 : 0;
      if (bitIdx < 32) {
        hi = ((hi << 1) | bit) >>> 0;
      } else {
        lo = ((lo << 1) | bit) >>> 0;
      }
      bitIdx++;
    }
  }
  return `${hi.toString(16).padStart(8, '0')}${lo.toString(16).padStart(8, '0')}`;
}

export function hammingDistance64Hex(aHex: string, bHex: string): number {
  if (aHex.length !== 16 || bHex.length !== 16) return 64;
  let dist = 0;
  for (let chunk = 0; chunk < 16; chunk += 8) {
    const a = parseInt(aHex.slice(chunk, chunk + 8), 16) >>> 0;
    const b = parseInt(bHex.slice(chunk, chunk + 8), 16) >>> 0;
    let x = (a ^ b) >>> 0;
    while (x !== 0) {
      dist += x & 1;
      x >>>= 1;
    }
  }
  return dist;
}

export async function computeAssetHashes(params: {
  asset: ImageAsset;
  blob: Blob;
  signal?: AbortSignal;
}): Promise<{ sha256: string; pHashHex: string | null }> {
  const { asset, blob, signal } = params;
  const digest = await computeStreamingChecksums({
    file: blob,
    signal,
  });

  if (asset.detectedFormat === 'aae' || asset.detectedFormat === 'unknown') {
    return { sha256: digest.sha256, pHashHex: null };
  }

  let bitmap: ImageBitmap | null = null;
  const sampleCanvas = createWorkingCanvas(9, 8);
  try {
    const decoded = await decodeStudioSourceToBitmap({
      blob,
      format: asset.detectedFormat,
    });
    bitmap = decoded.bitmap;
    const ctx = getWorking2DContext(sampleCanvas);
    ctx.drawImage(bitmap, 0, 0, 9, 8);
    const data = ctx.getImageData(0, 0, 9, 8).data;
    const luma = new Float32Array(72);
    for (let i = 0; i < 72; i++) {
      const p = i * 4;
      luma[i] = 0.2126 * data[p]! + 0.7152 * data[p + 1]! + 0.0722 * data[p + 2]!;
    }
    const pHashHex = computeDHashFrom9x8Luma(luma);
    return { sha256: digest.sha256, pHashHex };
  } catch {
    return { sha256: digest.sha256, pHashHex: null };
  } finally {
    bitmap?.close();
    releaseWorkingCanvas(sampleCanvas);
  }
}

export function groupExactAndSimilarAssets(
  assets: ImageAsset[],
  similarityThresholdPct = 84
): {
  exactGroups: DuplicateGroupResult[];
  similarityGroups: SimilarityGroupResult[];
} {
  // 1. Exact binary SHA-256 duplicates
  const bySha = new Map<string, ImageAsset[]>();
  for (const a of assets) {
    if (!a.sha256) continue;
    const list = bySha.get(a.sha256) ?? [];
    list.push(a);
    bySha.set(a.sha256, list);
  }

  const exactGroups: DuplicateGroupResult[] = [];
  let dupCounter = 0;
  for (const [sha256, list] of bySha.entries()) {
    if (list.length >= 2) {
      dupCounter++;
      exactGroups.push({
        groupId: `EXACT-${dupCounter}`,
        sha256,
        byteSize: list[0]!.fileSize,
        assetIds: list.map(i => i.id),
        assetNames: list.map(i => i.name),
      });
    }
  }

  // 2. Perceptual visual similarity (excludes pairs already flagged as exact identical SHA-256)
  const hashed = assets.filter(a => Boolean(a.pHashHex));
  const maxHamming = Math.max(0, Math.min(32, Math.round(((100 - similarityThresholdPct) / 100) * 64)));
  const visited = new Set<string>();
  const similarityGroups: SimilarityGroupResult[] = [];
  let simCounter = 0;

  for (let i = 0; i < hashed.length; i++) {
    const anchor = hashed[i]!;
    if (visited.has(anchor.id)) continue;

    const cluster: Array<{
      asset: ImageAsset;
      hammingDistance: number;
      similarityScorePct: number;
    }> = [{ asset: anchor, hammingDistance: 0, similarityScorePct: 100 }];

    for (let j = i + 1; j < hashed.length; j++) {
      const candidate = hashed[j]!;
      if (visited.has(candidate.id)) continue;
      // Skip if exact binary duplicate already grouped cleanly above
      if (anchor.sha256 && candidate.sha256 && anchor.sha256 === candidate.sha256) {
        continue;
      }
      const dist = hammingDistance64Hex(anchor.pHashHex!, candidate.pHashHex!);
      if (dist <= maxHamming) {
        const score = Math.round(((64 - dist) / 64) * 100);
        cluster.push({ asset: candidate, hammingDistance: dist, similarityScorePct: score });
      }
    }

    if (cluster.length >= 2) {
      simCounter++;
      for (const m of cluster) visited.add(m.asset.id);
      similarityGroups.push({
        groupId: `SIM-${simCounter}`,
        anchorAssetId: anchor.id,
        members: cluster.map(m => ({
          assetId: m.asset.id,
          name: m.asset.name,
          hammingDistance: m.hammingDistance,
          similarityScorePct: m.similarityScorePct,
          dimensions: m.asset.dimensions,
          fileSize: m.asset.fileSize,
        })),
        disclaimer: SIMILARITY_DISCLAIMER,
      });
    }
  }

  return { exactGroups, similarityGroups };
}
