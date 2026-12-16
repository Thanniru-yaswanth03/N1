'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Button } from '../../ui/Button';
import {
  buildPdfFromImages,
  PdfOrientationOption,
  PdfPageSizeOption,
} from '../../../lib/pdf-builder';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';

interface PdfImageEntry {
  id: string;
  name: string;
  file: File;
  width: number;
  height: number;
}

export function JpgToPdfTool() {
  const [images, setImages] = useWorkspaceScopedState<PdfImageEntry[]>('jpgpdf_images', []);
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const urlMapRef = useRef<Record<string, string>>({});

  const [pageSize, setPageSize] = useWorkspaceScopedState<PdfPageSizeOption>('jpgpdf_size', 'fit');
  const [orientation, setOrientation] = useWorkspaceScopedState<PdfOrientationOption>(
    'jpgpdf_orient',
    'auto'
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPdfBlob, setLastPdfBlob] = useWorkspaceScopedState<Blob | null>('jpgpdf_last_blob', null);

  useEffect(() => {
    const nextMap: Record<string, string> = {};
    for (const img of images) {
      nextMap[img.id] = URL.createObjectURL(img.file);
    }
    urlMapRef.current = nextMap;
    setUrlMap(nextMap);
    return () => {
      Object.values(nextMap).forEach(u => URL.revokeObjectURL(u));
    };
  }, [images]);

  const ingestFileArray = useCallback(
    (fileList: File[]) => {
      if (fileList.length === 0) return;
      setErrorMsg(null);
      fileList.forEach(file => {
        const looksLikeImg =
          file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
        if (!looksLikeImg) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          URL.revokeObjectURL(url);
          setImages(prev => [
            ...prev,
            {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              name: file.name,
              file,
              width: w,
              height: h,
            },
          ]);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          setErrorMsg(`Could not decode "${file.name}". Please ensure it is a valid image.`);
        };
        img.src = url;
      });
    },
    [setImages]
  );

  useIncomingToolHandoff('jpg-to-pdf', handoff => {
    if (handoff.files.length > 0) {
      ingestFileArray(handoff.files);
    }
  });

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    ingestFileArray(Array.from(files));
  };

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const moveImage = (index: number, delta: -1 | 1) => {
    setImages(prev => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const current = next[index]!;
      next[index] = next[targetIdx]!;
      next[targetIdx] = current;
      return next;
    });
  };

  const clearAllImages = () => {
    setImages([]);
    setLastPdfBlob(null);
    setErrorMsg(null);
  };

  const loadNormalizedImageBytes = async (
    item: PdfImageEntry
  ): Promise<{ bytes: Uint8Array; mimeType: string; name: string }> => {
    const rawBytes = new Uint8Array(await item.file.arrayBuffer());
    const isNativeJpeg =
      rawBytes.length >= 3 && rawBytes[0] === 0xff && rawBytes[1] === 0xd8 && rawBytes[2] === 0xff;
    const isNativePng =
      rawBytes.length >= 8 &&
      rawBytes[0] === 0x89 &&
      rawBytes[1] === 0x50 &&
      rawBytes[2] === 0x4e &&
      rawBytes[3] === 0x47;

    if (isNativeJpeg) {
      return { bytes: rawBytes, mimeType: 'image/jpeg', name: item.name };
    }
    if (isNativePng) {
      return { bytes: rawBytes, mimeType: 'image/png', name: item.name };
    }

    const tempUrl = URL.createObjectURL(item.file);
    try {
      const img = new Image();
      img.src = tempUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Unable to render "${item.name}".`));
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || item.width || 800;
      canvas.height = img.naturalHeight || item.height || 600;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
      }
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92));
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) {
        throw new Error(`Failed to encode "${item.name}" for PDF embedding.`);
      }
      return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: 'image/jpeg',
        name: item.name,
      };
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
  };

  const generatePdf = async () => {
    if (images.length === 0) return;
    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const prepared = [];
      for (const item of images) {
        prepared.push(await loadNormalizedImageBytes(item));
      }

      const pdfBytes = await buildPdfFromImages(prepared, {
        pageSize,
        orientation,
        marginPt: pageSize === 'fit' ? 0 : 24,
      });

      const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(pdfBuffer).set(pdfBytes);
      const finalPdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
      setLastPdfBlob(finalPdfBlob);
      const downloadUrl = URL.createObjectURL(finalPdfBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `n1_document_${Date.now()}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-8 rounded-2xl border-2 border-dashed border-n1-border-subtle hover:border-n1-accent-border bg-n1-surface text-center transition-colors">
        <input
          type="file"
          id="jpg-upload"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={e => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <label htmlFor="jpg-upload" className="cursor-pointer block">
          <div className="w-12 h-12 rounded-xl bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
            Click or drag JPG / PNG images here
          </span>
          <span className="text-xs text-[var(--color-text-muted)] mt-1 block">
            Assembles exact-aspect-ratio multi-page PDFs locally with zero uploads.
          </span>
        </label>
        <div className="mt-3 flex justify-center">
          <Link
            href="/studio/pdf?mode=images-to-pdf"
            className="text-xs font-medium text-n1-accent-text hover:underline"
          >
            Need Merge, Split, Compression, Text Extract, Annotate or Sign? Open Full PDF Studio →
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3.5 rounded-xl border border-n1-error-border bg-n1-error-soft text-n1-error-text text-xs font-mono">
          {errorMsg}
        </div>
      )}

      {images.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-n1-border-subtle bg-n1-surface">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-n1-text-secondary font-medium mr-1">Page Size:</span>
              {(['fit', 'a4', 'letter'] as const).map(sizeOpt => (
                <button
                  key={sizeOpt}
                  type="button"
                  onClick={() => setPageSize(sizeOpt)}
                  className={`px-3 py-1.5 text-xs rounded-lg border font-mono uppercase transition-colors ${
                    pageSize === sizeOpt
                      ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-semibold'
                      : 'border-n1-border-subtle text-n1-text-secondary'
                  }`}
                >
                  {sizeOpt === 'fit' ? 'Fit to Image' : sizeOpt.toUpperCase()}
                </button>
              ))}

              <span className="text-xs text-n1-text-secondary font-medium ml-2 mr-1">Orientation:</span>
              {(['auto', 'portrait', 'landscape'] as const).map(orient => (
                <button
                  key={orient}
                  type="button"
                  onClick={() => setOrientation(orient)}
                  className={`px-2.5 py-1.5 text-xs rounded-lg border font-mono capitalize transition-colors ${
                    orientation === orient
                      ? 'border-n1-board-border bg-n1-board-soft text-n1-board font-semibold'
                      : 'border-n1-border-subtle text-n1-text-secondary'
                  }`}
                >
                  {orient}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {lastPdfBlob && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void clipboardStore.addAssetItem({
                      blob: lastPdfBlob,
                      filename: `n1_document_${images.length}p.pdf`,
                      mimeType: 'application/pdf',
                      source: 'tool-output',
                      sourceLabel: 'JPG to PDF',
                    })
                  }
                >
                  + Shelf PDF
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={clearAllImages}>
                Clear All
              </Button>
              <Button variant="primary" size="sm" onClick={generatePdf} disabled={isGenerating}>
                {isGenerating ? 'Building PDF...' : `Generate & Download PDF (${images.length} pages)`}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {images.map((img, idx) => (
              <div
                key={img.id}
                className="relative rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden group"
              >
                {urlMap[img.id] ? (
                  <img src={urlMap[img.id]} alt={img.name} className="w-full h-36 object-cover" />
                ) : (
                  <div className="w-full h-36 bg-n1-surface-recessed flex items-center justify-center text-xs font-mono text-n1-text-muted">
                    Loading preview...
                  </div>
                )}
                <div className="p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-mono text-[var(--color-text-secondary)]">
                      Page {idx + 1} · {img.width}×{img.height}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveImage(idx, -1)}
                        title="Move Earlier"
                        aria-label={`Move ${img.name} earlier`}
                        className="px-1.5 py-0.5 rounded bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => moveImage(idx, 1)}
                        title="Move Later"
                        aria-label={`Move ${img.name} later`}
                        className="px-1.5 py-0.5 rounded bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeImage(idx)}
                    className="w-full text-n1-error-text hover:underline text-xs px-2 py-1 rounded bg-n1-error-soft"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
