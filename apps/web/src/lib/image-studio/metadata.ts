import { applyMetadataPolicy, extractExifSummary } from '../image-converter/metadata';
import type { ExifSummary, InputImageFormat, OutputImageFormat } from '../image-converter/types';
import type { MetadataPolicy, StudioOutputFormat } from './types';

export interface DeepImageMetadataAudit {
  exif: ExifSummary;
  hasGps: boolean;
  hasCameraInfo: boolean;
  hasTimestamps: boolean;
  hasAuthorOrSoftware: boolean;
  hasXmpOrIptc: boolean;
  hasEmbeddedThumbnail: boolean;
  hasIccProfile: boolean;
  software?: string;
  artist?: string;
  copyright?: string;
  xmpDetected: boolean;
  iptcDetected: boolean;
  colorProfileName?: string;
  warnings: string[];
}

export async function inspectDeepImageMetadata(
  fileOrBlob: Blob
): Promise<DeepImageMetadataAudit> {
  const exif = await extractExifSummary(fileOrBlob);
  let xmpDetected = false;
  let iptcDetected = false;
  let hasEmbeddedThumbnail = false;
  let hasIccProfile = false;
  let software: string | undefined;
  let artist: string | undefined;
  let copyright: string | undefined;
  let colorProfileName = exif.colorSpace;

  try {
    const slice = await fileOrBlob.slice(0, Math.min(fileOrBlob.size, 768 * 1024)).arrayBuffer();
    const bytes = new Uint8Array(slice);
    const asciiProbe = new TextDecoder('latin1').decode(bytes.slice(0, Math.min(bytes.length, 262144)));
    xmpDetected = asciiProbe.includes('http://ns.adobe.com/xap/1.0/') || asciiProbe.includes('<x:xmpmeta');
    iptcDetected = asciiProbe.includes('Photoshop 3.0') || asciiProbe.includes('8BIM');
    hasIccProfile = asciiProbe.includes('ICC_PROFILE') || asciiProbe.includes('iCCP');

    const exifr = await import('exifr');
    const rich = await exifr.parse(slice, {
      tiff: true,
      ifd0: {},
      ifd1: true,
      exif: true,
      gps: true,
      xmp: true,
      iptc: true,
      icc: true,
      mergeOutput: true,
      sanitize: true,
      reviveValues: true,
    });
    if (rich && typeof rich === 'object') {
      const r = rich as Record<string, unknown>;
      software = typeof r.Software === 'string' ? r.Software.trim() : undefined;
      artist = typeof r.Artist === 'string' ? r.Artist.trim() : typeof r.Creator === 'string' ? r.Creator.trim() : undefined;
      copyright = typeof r.Copyright === 'string' ? r.Copyright.trim() : undefined;
      hasEmbeddedThumbnail = Boolean(r.ThumbnailLength || r.JpgFromRaw || r.ThumbnailOffset);
      if (typeof r.ProfileDescription === 'string' && r.ProfileDescription.trim()) {
        hasIccProfile = true;
        colorProfileName = r.ProfileDescription.trim();
      }
    }
  } catch {
    // fallback safely to fast header/exifr summary
  }

  const hasCameraInfo = Boolean(exif.make || exif.model || exif.lensModel);
  const hasTimestamps = Boolean(exif.dateTimeOriginal);
  const hasAuthorOrSoftware = Boolean(software || artist || copyright);
  const warnings: string[] = [];

  if (exif.hasGps) {
    warnings.push('Embedded GPS coordinates detected. Strip GPS before sharing externally.');
  }
  if (hasEmbeddedThumbnail) {
    warnings.push('Embedded EXIF thumbnail detected. Redactions must flatten and strip thumbnails.');
  }

  return {
    exif,
    hasGps: exif.hasGps,
    hasCameraInfo,
    hasTimestamps,
    hasAuthorOrSoftware,
    hasXmpOrIptc: xmpDetected || iptcDetected,
    hasEmbeddedThumbnail,
    hasIccProfile,
    software,
    artist,
    copyright,
    xmpDetected,
    iptcDetected,
    colorProfileName,
    warnings,
  };
}

export async function applyStudioMetadataPolicy(params: {
  sourceBlob: Blob;
  encodedBlob: Blob;
  sourceFormat: InputImageFormat | 'svg' | 'ico';
  outputFormat: StudioOutputFormat;
  dimensions: { width: number; height: number };
  policy: MetadataPolicy;
}): Promise<{
  blob: Blob;
  gpsRemovedVerified: boolean;
  metadataStrippedVerified: boolean;
  warnings: string[];
}> {
  const { sourceBlob, encodedBlob, sourceFormat, outputFormat, dimensions, policy } = params;
  const warnings: string[] = [];

  // Forced full scrub if redaction privacy lock is active or BMP/ICO target
  const forceStripAll =
    policy.flattenedPrivacyLock ||
    policy.mode === 'strip-all' ||
    (policy.stripGps &&
      policy.stripCameraDetails &&
      policy.stripTimestamps &&
      policy.stripAuthorAndSoftware &&
      policy.stripEmbeddedThumbnail);

  let finalBlob = encodedBlob;

  if (!forceStripAll && (outputFormat === 'jpg' || outputFormat === 'jpeg' || outputFormat === 'png' || outputFormat === 'webp')) {
    const mappedMode =
      policy.mode === 'preserve-supported' && !policy.stripGps
        ? 'preserve-all'
        : 'preserve-no-gps';

    if (sourceFormat !== 'svg' && sourceFormat !== 'ico') {
      const sourceBytes = new Uint8Array(await sourceBlob.arrayBuffer());
      const result = await applyMetadataPolicy({
        encodedBlob,
        sourceBytes,
        sourceFormat,
        outputFormat: outputFormat as OutputImageFormat,
        metadataMode: mappedMode,
        dimensions,
      });
      finalBlob = result.blob;
      if (mappedMode === 'preserve-all' && !result.preserved) {
        warnings.push('Encoder/container discarded or skipped unsupported source EXIF metadata.');
      }
    }
  }

  // Independent parser verification on generated output bytes
  const postAudit = await extractExifSummary(finalBlob);
  const gpsRemovedVerified = !postAudit.hasGps;
  const metadataStrippedVerified = postAudit.rawTagsCount === 0 && !postAudit.hasGps;

  if (forceStripAll && !metadataStrippedVerified) {
    // Native Canvas encodes clean pixels without EXIF/XMP chunks; if something leaked, return pure encodedBlob
    finalBlob = encodedBlob;
    const recheck = await extractExifSummary(finalBlob);
    return {
      blob: finalBlob,
      gpsRemovedVerified: !recheck.hasGps,
      metadataStrippedVerified: recheck.rawTagsCount === 0 && !recheck.hasGps,
      warnings,
    };
  }

  return {
    blob: finalBlob,
    gpsRemovedVerified,
    metadataStrippedVerified,
    warnings,
  };
}

export function buildSafeMetadataExportReport(
  filename: string,
  audit: DeepImageMetadataAudit,
  includeSensitiveFields: boolean
): Record<string, unknown> {
  return {
    filename,
    includeSensitiveFields,
    hasGps: audit.hasGps,
    hasCameraInfo: audit.hasCameraInfo,
    hasTimestamps: audit.hasTimestamps,
    hasAuthorOrSoftware: audit.hasAuthorOrSoftware,
    hasXmpOrIptc: audit.hasXmpOrIptc,
    hasEmbeddedThumbnail: audit.hasEmbeddedThumbnail,
    hasIccProfile: audit.hasIccProfile,
    colorProfile: audit.colorProfileName ?? 'sRGB / Unknown',
    exifTagCount: audit.exif.rawTagsCount,
    ...(includeSensitiveFields
      ? {
          make: audit.exif.make ?? null,
          model: audit.exif.model ?? null,
          lensModel: audit.exif.lensModel ?? null,
          dateTimeOriginal: audit.exif.dateTimeOriginal ?? null,
          software: audit.software ?? null,
          artist: audit.artist ?? null,
          copyright: audit.copyright ?? null,
          gpsLatitude: audit.exif.gpsLatitude ?? null,
          gpsLongitude: audit.exif.gpsLongitude ?? null,
        }
      : {
          redactedNotice:
            'Sensitive GPS/device/timestamp/author values omitted by default (enable opt-in checkbox to export).',
        }),
  };
}
