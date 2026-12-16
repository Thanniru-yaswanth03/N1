import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { recognizeImageBlobWithOcr, recognizePdfPagesSequentially } from './engine';
import type { OcrLanguageCode, OcrPageResult, OcrPreprocessConfig } from './types';

export const OCR_STUDIO_OPERATION_CATALOG = [
  {
    id: 'studio.ocr.recognize-image',
    title: 'Local Image & Region OCR',
    resourceClass: 'cpu-intensive' as const,
  },
  {
    id: 'studio.ocr.recognize-pdf',
    title: 'Local Scanned PDF Page OCR',
    resourceClass: 'memory-intensive' as const,
  },
] as const;

export interface OcrImageJobInput {
  blob: Blob;
  sourceName: string;
  languages: readonly OcrLanguageCode[];
  config: OcrPreprocessConfig;
  lowMemoryMode?: boolean;
}

export interface OcrImageJobOutput {
  page: OcrPageResult;
  processedBlob: Blob;
}

export interface OcrPdfJobInput {
  pdfBytes: Uint8Array;
  sourceName: string;
  pageNumbers?: number[];
  password?: string;
  languages: readonly OcrLanguageCode[];
  config: OcrPreprocessConfig;
  lowMemoryMode?: boolean;
  onPageDone?: (page: OcrPageResult, previewBlob: Blob) => void;
}

export interface OcrPdfJobOutput {
  pages: OcrPageResult[];
  previewBlobsByPage: Map<number, Blob>;
}

export const studioOcrImageAdapter: OperationAdapter<
  Record<string, never>,
  OcrImageJobInput,
  OcrImageJobOutput
> = {
  operation: {
    id: 'studio.ocr.recognize-image',
    toolSlug: 'ocr-studio',
    version: '2.0.0',
    title: 'Local Image OCR Recognition',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return recognizeImageBlobWithOcr({
      ...input,
      signal: ctx.signal,
      onProgress: prog =>
        ctx.onProgress(prog.progress, prog.message, {
          completedUnits: prog.progress >= 1 ? 1 : 0,
          totalUnits: 1,
        }),
    });
  },
};

export const studioOcrPdfAdapter: OperationAdapter<
  Record<string, never>,
  OcrPdfJobInput,
  OcrPdfJobOutput
> = {
  operation: {
    id: 'studio.ocr.recognize-pdf',
    toolSlug: 'ocr-studio',
    version: '2.0.0',
    title: 'Local Scanned PDF OCR Recognition',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: false,
  },
  async run(input, _cfg, ctx) {
    return recognizePdfPagesSequentially({
      ...input,
      signal: ctx.signal,
      onProgress: prog =>
        ctx.onProgress(prog.progress, prog.message, {
          completedUnits: Math.max(0, (prog.activePage ?? 1) - 1),
          totalUnits: prog.totalPages ?? 1,
        }),
    });
  },
};

let ocrAdaptersRegistered = false;

export function ensureOcrOperationsRegistered(): void {
  if (ocrAdaptersRegistered) return;
  processingEngine.registerAdapter(studioOcrImageAdapter);
  processingEngine.registerAdapter(studioOcrPdfAdapter);
  ocrAdaptersRegistered = true;
}
