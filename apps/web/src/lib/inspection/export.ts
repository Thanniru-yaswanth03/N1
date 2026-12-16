import type { InspectedFileRecord } from './types';

/**
 * Neutralizes spreadsheet formula injection (CSV CWE-1236) cleanly when opening
 * exported metadata tables in Excel/LibreOffice/Google Sheets.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(raw);
  const guarded = needsFormulaGuard ? `'${raw}` : raw;
  const escaped = guarded.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function serializeInspectionJson(
  items: readonly InspectedFileRecord[],
  options: { includeSensitiveMetadata?: boolean } = {}
): string {
  const includeSensitive = Boolean(options.includeSensitiveMetadata);
  const report = {
    exportedAt: new Date().toISOString(),
    generator: 'N1 Lens (Local Browser Inspector)',
    includesSensitiveMetadata: includeSensitive,
    fileCount: items.length,
    files: items.map(item => ({
      name: item.name,
      extension: item.extension,
      sizeBytes: item.size,
      declaredMime: item.declaredMimeType,
      detectedFormat: item.detection.formatLabel,
      detectedMime: item.detection.detectedMime,
      confidence: item.detection.confidence,
      mismatch: item.detection.isMismatch,
      warnings: item.detection.warnings,
      image: item.image
        ? {
            width: item.image.width,
            height: item.image.height,
            megapixels: item.image.megapixels,
            colorModel: item.image.colorModel,
            estimatedDecodedRamBytes: item.image.estimatedDecodedRamBytes,
            hasGpsMetadata: item.image.hasGpsMetadata,
            ...(includeSensitive
              ? {
                  cameraMake: item.image.cameraMake,
                  cameraModel: item.image.cameraModel,
                  dateTaken: item.image.dateTaken,
                }
              : {}),
          }
        : undefined,
      pdf: item.pdf
        ? {
            version: item.pdf.pdfVersion,
            pageCount: item.pdf.pageCount,
            pageDimensions: item.pdf.pageDimensions,
            isEncrypted: item.pdf.isEncrypted,
            hasJavaScriptMarkers: item.pdf.hasJavaScriptMarkers,
            ...(includeSensitive
              ? { title: item.pdf.title, author: item.pdf.author }
              : {}),
          }
        : undefined,
      media: item.media,
      text: item.text,
      archive: item.archive
        ? {
            format: item.archive.format,
            entryCount: item.archive.entryCount,
            bombRisk: item.archive.bombRisk,
            unsafePathsCount: item.archive.unsafePathsCount,
          }
        : undefined,
      checksums: item.checksums
        ? {
            sha256: item.checksums.sha256,
            sha512: item.checksums.sha512,
            bytesHashed: item.checksums.bytesHashed,
          }
        : undefined,
    })),
  };
  return JSON.stringify(report, null, 2);
}

export function serializeInspectionCsv(
  items: readonly InspectedFileRecord[],
  options: { includeSensitiveMetadata?: boolean } = {}
): string {
  const includeSensitive = Boolean(options.includeSensitiveMetadata);
  const headers = [
    'Name',
    'Extension',
    'SizeBytes',
    'DeclaredMIME',
    'DetectedFormat',
    'DetectedMIME',
    'Confidence',
    'ExtensionMismatch',
    'Dimensions',
    'SHA256',
    ...(includeSensitive ? ['SensitiveFlags'] : []),
  ];

  const rows = items.map(it => {
    const dims = it.image && it.image.width > 0
      ? `${it.image.width}x${it.image.height}`
      : it.media?.width
        ? `${it.media.width}x${it.media.height}`
        : it.pdf?.pageCount !== null && it.pdf?.pageCount !== undefined
          ? `${it.pdf.pageCount} pages`
          : '';
    const cells: unknown[] = [
      it.name,
      it.extension,
      it.size,
      it.declaredMimeType,
      it.detection.formatLabel,
      it.detection.detectedMime,
      it.detection.confidence,
      it.detection.isMismatch ? 'YES' : 'NO',
      dims,
      it.checksums?.sha256 ?? '',
      ...(includeSensitive ? [it.sensitiveMetadataFlags.join('; ')] : []),
    ];
    return cells.map(sanitizeCsvCell).join(',');
  });

  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}

export function serializeChecksumManifest(items: readonly InspectedFileRecord[]): string {
  const lines: string[] = [];
  for (const item of items) {
    if (item.checksums?.sha256) {
      lines.push(`${item.checksums.sha256}  ${item.name}`);
    }
  }
  return lines.join('\n');
}
