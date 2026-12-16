import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import {
  buildSplitPdfZip,
  buildStudioPdfFromImages,
  compressPdfDocument,
  exportEditedPdfDocument,
} from './processor';
import { extractEmbeddedPdfText, renderPdfPagesToExportImages } from './renderer';
import type {
  PdfAnnotationItem,
  PdfCompressionConfig,
  PdfCompressionOutcome,
  PdfDocumentRecipeSnapshot,
  PdfFromImagesConfig,
  PdfHeaderFooterConfig,
  PdfImageQueueEntry,
  PdfMetadataConfig,
  PdfPageNumbersConfig,
  PdfPagePlanItem,
  PdfRenderedPageImage,
  PdfSplitOutputResult,
  PdfTextExtractionResult,
  PdfToImagesConfig,
  PdfWatermarkConfig,
} from './types';

export const PDF_STUDIO_OPERATION_CATALOG = [
  { id: 'studio.pdf.export', title: 'Organize, Annotate & Export PDF', resourceClass: 'memory-intensive' },
  { id: 'studio.pdf.split-zip', title: 'Split PDF into Individual / Range Parts (ZIP)', resourceClass: 'memory-intensive' },
  { id: 'studio.pdf.images-to-pdf', title: 'Convert Images to Multi-Page PDF', resourceClass: 'media-intensive' },
  { id: 'studio.pdf.to-images', title: 'Render PDF Pages to PNG / JPEG / WebP', resourceClass: 'media-intensive' },
  { id: 'studio.pdf.extract-text', title: 'Extract Embedded PDF Text (TXT / JSON)', resourceClass: 'cpu-intensive' },
  { id: 'studio.pdf.compress', title: 'Optimize / Recompress PDF Document', resourceClass: 'media-intensive' },
] as const;

export interface PdfExportInput {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  annotations: PdfAnnotationItem[];
  pageNumbers: PdfPageNumbersConfig;
  headerFooter: PdfHeaderFooterConfig;
  watermark: PdfWatermarkConfig;
  metadata: PdfMetadataConfig;
  filename: string;
}

export interface PdfExportResult {
  blob: Blob;
  filename: string;
  pageCount: number;
}

export interface PdfSplitZipInput {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  groups: number[][];
  baseStem: string;
  metadata: PdfMetadataConfig;
}

export interface PdfImagesInput {
  entries: PdfImageQueueEntry[];
  config: PdfFromImagesConfig;
  filename: string;
}

export interface PdfToImagesInput {
  bytes: Uint8Array;
  baseStem: string;
  password?: string;
  zeroBasedIndices: number[];
  rotationsDegByIndex?: Map<number, number>;
  config: PdfToImagesConfig;
}

export interface PdfTextExtractInput {
  bytes: Uint8Array;
  documentName: string;
  password?: string;
  zeroBasedIndices?: number[];
}

export interface PdfCompressInput {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  recipe: PdfDocumentRecipeSnapshot;
  config: PdfCompressionConfig;
  baseStem: string;
  originalBytesTotal: number;
}

let pdfAdaptersRegistered = false;

export const studioPdfExportAdapter: OperationAdapter<
  Record<string, never>,
  PdfExportInput,
  PdfExportResult
> = {
  operation: {
    id: 'studio.pdf.export',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'PDF Studio Export',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(0.2, 'Compiling organized PDF document...', { completedUnits: 0, totalUnits: 1 });
    const res = await exportEditedPdfDocument({
      sourceBytesById: input.sourceBytesById,
      plan: input.plan,
      annotations: input.annotations,
      pageNumbers: input.pageNumbers,
      headerFooter: input.headerFooter,
      watermark: input.watermark,
      metadata: input.metadata,
      signal: ctx.signal,
    });
    ctx.onProgress(1, 'PDF document ready', { completedUnits: 1, totalUnits: 1 });
    return {
      blob: new Blob([Uint8Array.from(res.bytes)], { type: 'application/pdf' }),
      filename: input.filename,
      pageCount: res.pageCount,
    };
  },
};

export const studioPdfSplitZipAdapter: OperationAdapter<
  Record<string, never>,
  PdfSplitZipInput,
  PdfSplitOutputResult
> = {
  operation: {
    id: 'studio.pdf.split-zip',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'PDF Split to ZIP Archive',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(0.15, 'Splitting PDF parts locally...', { completedUnits: 0, totalUnits: input.groups.length });
    const res = await buildSplitPdfZip({
      ...input,
      signal: ctx.signal,
    });
    ctx.onProgress(1, 'ZIP ready', { completedUnits: input.groups.length, totalUnits: input.groups.length });
    return res;
  },
};

export const studioPdfFromImagesAdapter: OperationAdapter<
  Record<string, never>,
  PdfImagesInput,
  PdfExportResult
> = {
  operation: {
    id: 'studio.pdf.images-to-pdf',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'Build PDF from Images',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(0.2, 'Embedding images into PDF...', { completedUnits: 0, totalUnits: input.entries.length });
    const res = await buildStudioPdfFromImages({
      entries: input.entries,
      config: input.config,
      signal: ctx.signal,
    });
    ctx.onProgress(1, 'PDF built', { completedUnits: input.entries.length, totalUnits: input.entries.length });
    return {
      blob: new Blob([Uint8Array.from(res.bytes)], { type: 'application/pdf' }),
      filename: input.filename,
      pageCount: res.pageCount,
    };
  },
};

export const studioPdfToImagesAdapter: OperationAdapter<
  Record<string, never>,
  PdfToImagesInput,
  PdfRenderedPageImage[]
> = {
  operation: {
    id: 'studio.pdf.to-images',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'Render PDF Pages to Images',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    return renderPdfPagesToExportImages({
      ...input,
      signal: ctx.signal,
      onProgress: (cur, tot) =>
        ctx.onProgress(tot > 0 ? cur / tot : 0, `Rendering page ${cur}/${tot}`, {
          completedUnits: cur,
          totalUnits: tot,
        }),
    });
  },
};

export const studioPdfExtractTextAdapter: OperationAdapter<
  Record<string, never>,
  PdfTextExtractInput,
  PdfTextExtractionResult
> = {
  operation: {
    id: 'studio.pdf.extract-text',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'Extract Embedded PDF Text',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return extractEmbeddedPdfText({
      ...input,
      signal: ctx.signal,
      onProgress: (cur, tot) =>
        ctx.onProgress(tot > 0 ? cur / tot : 0, `Reading page ${cur}/${tot}`, {
          completedUnits: cur,
          totalUnits: tot,
        }),
    });
  },
};

export const studioPdfCompressAdapter: OperationAdapter<
  Record<string, never>,
  PdfCompressInput,
  PdfCompressionOutcome
> = {
  operation: {
    id: 'studio.pdf.compress',
    toolSlug: 'jpg-to-pdf',
    version: '2.0.0',
    title: 'Compress PDF Document',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: false,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    return compressPdfDocument({
      ...input,
      signal: ctx.signal,
      onProgress: (cur, tot) =>
        ctx.onProgress(tot > 0 ? cur / tot : 0, `Optimizing (${cur}/${tot})`, {
          completedUnits: cur,
          totalUnits: tot,
        }),
    });
  },
};

export function registerPdfStudioOperations(): void {
  if (pdfAdaptersRegistered) return;
  processingEngine.registerAdapter(studioPdfExportAdapter);
  processingEngine.registerAdapter(studioPdfSplitZipAdapter);
  processingEngine.registerAdapter(studioPdfFromImagesAdapter);
  processingEngine.registerAdapter(studioPdfToImagesAdapter);
  processingEngine.registerAdapter(studioPdfExtractTextAdapter);
  processingEngine.registerAdapter(studioPdfCompressAdapter);
  pdfAdaptersRegistered = true;
}
