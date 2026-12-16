import type { PdfMetadataFields, PdfSafetyReport } from './types';

export const MAX_PDF_FILE_BYTES = 150 * 1024 * 1024;
export const MAX_PDF_PAGES = 1000;
export const MAX_PDF_RENDER_EDGE_PX = 3600;
export const MAX_PDF_PAGE_DIM_PT = 14400; // PDF 1.7 architectural max user units (200 in)

export function hasValidPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i <= limit - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function scanPdfTokensChunked(bytes: Uint8Array): {
  hasEmbeddedJavaScript: boolean;
  hasOpenAction: boolean;
  hasLaunchAction: boolean;
  hasExternalUriActions: boolean;
  hasEmbeddedFiles: boolean;
  hasAcroForm: boolean;
  hasOutlines: boolean;
  hasDigitalSignatures: boolean;
  hasEncryptMarker: boolean;
} {
  // Probe first 2 MB + last 512 KB safely in Latin-1 for structure/security tokens
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 2 * 1024 * 1024)));
  const tailStart = Math.max(0, bytes.length - 512 * 1024);
  const tail = tailStart > 0 ? new TextDecoder('latin1').decode(bytes.subarray(tailStart)) : '';
  const corpus = `${head}\n${tail}`;

  return {
    hasEmbeddedJavaScript: /\/JavaScript\b|\/JS\b/.test(corpus),
    hasOpenAction: /\/OpenAction\b/.test(corpus),
    hasLaunchAction: /\/Launch\b/.test(corpus),
    hasExternalUriActions: /\/URI\b/.test(corpus),
    hasEmbeddedFiles: /\/EmbeddedFiles\b|\/Filespec\b/.test(corpus),
    hasAcroForm: /\/AcroForm\b/.test(corpus),
    hasOutlines: /\/Outlines\b/.test(corpus),
    hasDigitalSignatures: /\/ByteRange\b|\/Sig\b/.test(corpus),
    hasEncryptMarker: /\/Encrypt\b/.test(corpus),
  };
}

export interface InspectedPdfLoadedInfo {
  safety: PdfSafetyReport;
  pageDimensionsPt: Array<{ widthPt: number; heightPt: number; rotationDeg: number }>;
  requiresPassword: boolean;
}

/**
 * Validates raw PDF structure, detects dangerous embedded triggers/JS/attachments,
 * checks encryption without bypassing passwords (`ignoreEncryption: false`), and reads page geometry.
 */
export async function inspectPdfSafetyAndStructure(
  bytes: Uint8Array,
  filename: string
): Promise<InspectedPdfLoadedInfo> {
  if (bytes.byteLength === 0) {
    throw new Error(`"${filename}" is empty (0 bytes).`);
  }
  if (bytes.byteLength > MAX_PDF_FILE_BYTES) {
    throw new Error(
      `"${filename}" exceeds N1 Studio's ${Math.round(MAX_PDF_FILE_BYTES / (1024 * 1024))} MB local PDF safety cap.`
    );
  }
  if (!hasValidPdfHeader(bytes)) {
    throw new Error(`"${filename}" is missing a valid %PDF- header signature.`);
  }

  const tokens = scanPdfTokensChunked(bytes);
  const warnings: string[] = [];

  if (tokens.hasEmbeddedJavaScript) {
    warnings.push('Embedded PDF JavaScript (/JS) detected — scripting is disabled in N1 viewer.');
  }
  if (tokens.hasOpenAction) {
    warnings.push('Automatic /OpenAction trigger detected — automatic actions are suppressed.');
  }
  if (tokens.hasLaunchAction) {
    warnings.push('External /Launch command action detected and blocked from execution.');
  }
  if (tokens.hasExternalUriActions) {
    warnings.push('External /URI links detected inside PDF; automatic remote fetches are disabled.');
  }
  if (tokens.hasEmbeddedFiles) {
    warnings.push('Embedded file attachments detected — never executed automatically.');
  }
  if (tokens.hasDigitalSignatures) {
    warnings.push('Cryptographic digital signature detected. Editing or saving invalidates existing signatures.');
  }
  if (tokens.hasAcroForm || tokens.hasOutlines) {
    warnings.push('Forms (/AcroForm) or bookmarks (/Outlines) detected — splitting/reordering page trees may not preserve document-level outlines.');
  }

  const emptyMeta: PdfMetadataFields = {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
  };

  try {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });

    const pages = doc.getPages();
    if (pages.length === 0) {
      throw new Error(`"${filename}" contains zero readable pages.`);
    }
    if (pages.length > MAX_PDF_PAGES) {
      throw new Error(
        `"${filename}" has ${pages.length} pages, exceeding the ${MAX_PDF_PAGES}-page client browser safety ceiling.`
      );
    }

    const pageDimensionsPt = pages.map(p => {
      const sz = p.getSize();
      const rot = p.getRotation().angle % 360;
      const clampedW = Math.max(1, Math.min(MAX_PDF_PAGE_DIM_PT, sz.width));
      const clampedH = Math.max(1, Math.min(MAX_PDF_PAGE_DIM_PT, sz.height));
      return {
        widthPt: Math.round(clampedW * 100) / 100,
        heightPt: Math.round(clampedH * 100) / 100,
        rotationDeg: rot < 0 ? rot + 360 : rot,
      };
    });

    const metadata: PdfMetadataFields = {
      title: doc.getTitle() ?? '',
      author: doc.getAuthor() ?? '',
      subject: doc.getSubject() ?? '',
      keywords: doc.getKeywords() ?? '',
      creator: doc.getCreator() ?? '',
      producer: doc.getProducer() ?? '',
    };

    const safety: PdfSafetyReport = {
      isValidHeader: true,
      fileSize: bytes.byteLength,
      pageCount: pages.length,
      isEncrypted: doc.isEncrypted,
      hasEmbeddedJavaScript: tokens.hasEmbeddedJavaScript,
      hasOpenAction: tokens.hasOpenAction,
      hasLaunchAction: tokens.hasLaunchAction,
      hasExternalUriActions: tokens.hasExternalUriActions,
      hasEmbeddedFiles: tokens.hasEmbeddedFiles,
      hasAcroForm: tokens.hasAcroForm,
      hasOutlines: tokens.hasOutlines,
      hasDigitalSignatures: tokens.hasDigitalSignatures,
      metadata,
      warnings,
    };

    return {
      safety,
      pageDimensionsPt,
      requiresPassword: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isEncryptedErr = /encrypt|password/i.test(msg) || tokens.hasEncryptMarker;
    if (isEncryptedErr) {
      warnings.unshift(
        'Document is encrypted / password-protected. Enter the user password to unlock read/render/extract in PDF.js; pdf-lib cannot mutate encrypted documents without a clean unencrypted stream.'
      );
      return {
        safety: {
          isValidHeader: true,
          fileSize: bytes.byteLength,
          pageCount: 0,
          isEncrypted: true,
          hasEmbeddedJavaScript: tokens.hasEmbeddedJavaScript,
          hasOpenAction: tokens.hasOpenAction,
          hasLaunchAction: tokens.hasLaunchAction,
          hasExternalUriActions: tokens.hasExternalUriActions,
          hasEmbeddedFiles: tokens.hasEmbeddedFiles,
          hasAcroForm: tokens.hasAcroForm,
          hasOutlines: tokens.hasOutlines,
          hasDigitalSignatures: tokens.hasDigitalSignatures,
          metadata: emptyMeta,
          warnings,
        },
        pageDimensionsPt: [],
        requiresPassword: true,
      };
    }
    throw new Error(`Malformed or unreadable PDF "${filename}": ${msg}`);
  }
}

/**
 * Parses 1-based page expressions such as "1-3, 5, 7-9" deterministically.
 * Rejects reversed ranges, zero/negative indices, out-of-bounds numbers, or non-numeric garbage.
 */
export function parsePageRangeExpression(
  expr: string,
  totalPages: number
): { valid: boolean; zeroBasedIndices: number[]; error?: string } {
  if (totalPages <= 0) {
    return { valid: false, zeroBasedIndices: [], error: 'Document has 0 pages.' };
  }
  const trimmed = expr.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return {
      valid: true,
      zeroBasedIndices: Array.from({ length: totalPages }, (_, i) => i),
    };
  }

  const tokens = trimmed.split(',').map(t => t.trim()).filter(Boolean);
  if (tokens.length === 0) {
    return { valid: false, zeroBasedIndices: [], error: 'Enter page numbers or ranges (e.g. 1-3, 5).' };
  }

  const indices: number[] = [];
  const seen = new Set<number>();

  for (const tok of tokens) {
    const dashMatch = /^(\d+)\s*-\s*(\d+)$/.exec(tok);
    if (dashMatch) {
      const start = Number(dashMatch[1]);
      const end = Number(dashMatch[2]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > totalPages || start > end) {
        return {
          valid: false,
          zeroBasedIndices: [],
          error: `Invalid range "${tok}". Valid bounds are 1–${totalPages}.`,
        };
      }
      for (let p = start; p <= end; p++) {
        const idx = p - 1;
        if (!seen.has(idx)) {
          seen.add(idx);
          indices.push(idx);
        }
      }
      continue;
    }

    if (/^\d+$/.test(tok)) {
      const p = Number(tok);
      if (p < 1 || p > totalPages) {
        return {
          valid: false,
          zeroBasedIndices: [],
          error: `Page ${p} is outside valid bounds (1–${totalPages}).`,
        };
      }
      const idx = p - 1;
      if (!seen.has(idx)) {
        seen.add(idx);
        indices.push(idx);
      }
      continue;
    }

    return {
      valid: false,
      zeroBasedIndices: [],
      error: `Unrecognized page range token "${tok}". Use numbers and hyphens like "1-3, 5".`,
    };
  }

  return { valid: true, zeroBasedIndices: indices };
}

/**
 * Splits a multi-range string such as "1-2; 3-4" into separate document chunks for batch splitting.
 */
export function parseSplitGroupsExpression(
  expr: string,
  totalPages: number
): { valid: boolean; groups: number[][]; error?: string } {
  const parts = expr.split(';').map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { valid: false, groups: [], error: 'Specify semicolon-separated page groups (e.g. 1-2; 3-5).' };
  }
  const groups: number[][] = [];
  for (const part of parts) {
    const parsed = parsePageRangeExpression(part, totalPages);
    if (!parsed.valid) {
      return { valid: false, groups: [], error: parsed.error };
    }
    groups.push(parsed.zeroBasedIndices);
  }
  return { valid: true, groups };
}
