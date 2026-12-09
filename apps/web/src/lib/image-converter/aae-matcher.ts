import { AaeMatchInfo, AaeMatchStatus, QueueItem } from './types';

const AAE_ELIGIBLE_ORIGINAL_FORMATS = new Set(['jpg', 'jpeg', 'heic', 'heif']);
const AAE_ELIGIBLE_ORIGINAL_EXTENSIONS = new Set(['jpg', 'jpeg', 'heic', 'heif']);

export function getFileStem(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || filename;
  const idx = base.lastIndexOf('.');
  return (idx > 0 ? base.slice(0, idx) : base).toLowerCase();
}

export function getDirectoryPath(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash > 0 ? normalized.slice(0, lastSlash) : '';
}

function isEligibleOriginalImage(item: QueueItem): boolean {
  if (item.detection.detectedFormat === 'aae') return false;
  if (AAE_ELIGIBLE_ORIGINAL_FORMATS.has(item.detection.detectedFormat)) return true;
  if (
    item.detection.detectedFormat === 'unknown' &&
    AAE_ELIGIBLE_ORIGINAL_EXTENSIONS.has(item.detection.claimedExtension)
  ) {
    return false; // invalid/corrupted binary signature cannot serve as valid original
  }
  return false;
}

/**
 * Matches all Apple AAE sidecar items against imported original images (JPG, JPEG, HEIC, HEIF).
 * Rules:
 * - Case-insensitive base filename stem matching (e.g. IMG_1001.AAE -> IMG_1001.HEIC)
 * - Prioritizes matching files inside the exact same directory
 * - Detects single matches, missing originals, and ambiguous multi-matches
 * - Preserves manual user overrides when present
 */
export function resolveAaeMatches(
  items: QueueItem[],
  manualLinks: Record<string, string> = {}
): QueueItem[] {
  const eligibleOriginals = items.filter(isEligibleOriginalImage);
  const originalsById = new Map(eligibleOriginals.map(img => [img.id, img]));

  // Map imageId -> list of linked AAE item IDs
  const linkedAaeByImageId = new Map<string, string[]>();

  const nextItems = items.map(item => {
    if (item.detection.detectedFormat !== 'aae') {
      return item;
    }

    const manualImageId = manualLinks[item.id];
    if (manualImageId && originalsById.has(manualImageId)) {
      const target = originalsById.get(manualImageId)!;
      const existing = linkedAaeByImageId.get(target.id) || [];
      existing.push(item.id);
      linkedAaeByImageId.set(target.id, existing);

      const matchInfo: AaeMatchInfo = {
        status: 'Original image matched',
        matchedImageId: target.id,
        candidateImageIds: [target.id],
        manualOverride: true,
        reason: `Manually associated with ${target.relativePath}`,
      };
      return { ...item, aaeMatch: matchInfo };
    }

    const aaeStem = getFileStem(item.name);
    const aaeDir = item.relativeDir.toLowerCase();

    // Exact stem matches across eligible originals
    const allStemMatches = eligibleOriginals.filter(img => getFileStem(img.name) === aaeStem);
    const sameDirMatches = allStemMatches.filter(img => img.relativeDir.toLowerCase() === aaeDir);

    let status: AaeMatchStatus;
    let matchedImageId: string | null = null;
    let candidateImageIds: string[] = [];
    let reason: string;

    if (sameDirMatches.length === 1) {
      const target = sameDirMatches[0]!;
      status = 'Original image matched';
      matchedImageId = target.id;
      candidateImageIds = [target.id];
      reason = `Matched ${target.name} in the same directory`;
      const existing = linkedAaeByImageId.get(target.id) || [];
      existing.push(item.id);
      linkedAaeByImageId.set(target.id, existing);
    } else if (sameDirMatches.length > 1) {
      status = 'Ambiguous original match';
      candidateImageIds = sameDirMatches.map(m => m.id);
      reason = `Multiple matching originals found in the same folder (${sameDirMatches.map(m => m.name).join(', ')})`;
    } else if (allStemMatches.length === 1) {
      const target = allStemMatches[0]!;
      status = 'Original image matched';
      matchedImageId = target.id;
      candidateImageIds = [target.id];
      reason =
        aaeDir === '' && target.relativeDir === ''
          ? `Matched ${target.name}`
          : `Matched ${target.relativePath} (cross-folder stem match)`;
      const existing = linkedAaeByImageId.get(target.id) || [];
      existing.push(item.id);
      linkedAaeByImageId.set(target.id, existing);
    } else if (allStemMatches.length > 1) {
      status = 'Ambiguous original match';
      candidateImageIds = allStemMatches.map(m => m.id);
      reason = `${allStemMatches.length} potential originals match "${aaeStem}" across folders. Select the correct file manually.`;
    } else {
      // Secondary fallback: check Apple's edited naming pair (IMG_1001.AAE vs IMG_E1001.JPG / HEIC)
      const imgNumMatch = /^img_(\d+)$/i.exec(aaeStem);
      const editedPairStem = imgNumMatch ? `img_e${imgNumMatch[1]}` : null;
      const editedCandidates = editedPairStem
        ? eligibleOriginals.filter(img => getFileStem(img.name) === editedPairStem)
        : [];

      if (editedCandidates.length > 0) {
        status = 'Ambiguous original match';
        candidateImageIds = editedCandidates.map(c => c.id);
        reason = `No exact "${aaeStem}" original found, but Apple edited file(s) (${editedCandidates
          .map(c => c.name)
          .join(', ')}) exist. Confirm association manually.`;
      } else {
        status = 'Original image missing';
        reason = `No matching JPG, JPEG, HEIC, or HEIF original named "${aaeStem}" was imported.`;
      }
    }

    return {
      ...item,
      aaeMatch: {
        status,
        matchedImageId,
        candidateImageIds,
        manualOverride: false,
        reason,
      },
    };
  });

  // Back-link matched AAE IDs onto the original image items
  return nextItems.map(item => {
    if (item.detection.detectedFormat === 'aae') return item;
    const linked = linkedAaeByImageId.get(item.id);
    if (linked && linked.length > 0) {
      return { ...item, linkedAaeIds: linked };
    }
    if (item.linkedAaeIds) {
      const copy = { ...item };
      delete copy.linkedAaeIds;
      return copy;
    }
    return item;
  });
}

/**
 * Generates readable JSON export for one or all parsed AAE sidecars.
 */
export function buildAaeMetadataExportJson(
  aaeItems: QueueItem[],
  allItems: QueueItem[]
): string {
  const byId = new Map(allItems.map(i => [i.id, i]));
  const exportPayload = aaeItems
    .filter(item => item.detection.detectedFormat === 'aae')
    .map(aae => ({
      sidecarFile: aae.relativePath,
      sizeBytes: aae.size,
      matchStatus: aae.aaeMatch?.status || 'Original image missing',
      matchedOriginal:
        aae.aaeMatch?.matchedImageId && byId.has(aae.aaeMatch.matchedImageId)
          ? byId.get(aae.aaeMatch.matchedImageId)!.relativePath
          : null,
      matchReason: aae.aaeMatch?.reason || '',
      plistFormat: aae.aaeData?.format || 'unknown',
      adjustmentFormatIdentifier: aae.aaeData?.adjustmentFormatIdentifier || null,
      adjustmentFormatVersion: aae.aaeData?.adjustmentFormatVersion || null,
      adjustmentEditorBundleID: aae.aaeData?.adjustmentEditorBundleID || null,
      adjustmentTimestamp: aae.aaeData?.adjustmentTimestamp || null,
      hasDecodableAdjustments: aae.aaeData?.hasDecodableAdjustments ?? false,
      hasUnsupportedOpaqueAdjustments: aae.aaeData?.hasUnsupportedOpaqueAdjustments ?? true,
      unsupportedReasons: aae.aaeData?.unsupportedReasons || [],
      operations: aae.aaeData?.operations || [],
      rawPlist: aae.aaeData?.rawPlist || {},
    }));

  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'N1 Universal Batch Image Converter — Local Apple AAE Inspector',
      count: exportPayload.length,
      sidecars: exportPayload,
    },
    null,
    2
  );
}
