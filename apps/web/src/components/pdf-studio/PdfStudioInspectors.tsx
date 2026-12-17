'use client';

import React, { useRef, useState } from 'react';
import { zipSync } from 'fflate';
import type { N1PdfStudioController, PdfStudioSnapshot } from '../../lib/pdf-studio/studio-store';
import type { PdfPagePlanItem } from '../../lib/pdf-studio/types';
import { Button } from '../ui/Button';

interface PdfStudioInspectorsProps {
  controller: N1PdfStudioController;
  snapshot: PdfStudioSnapshot;
  activePage: PdfPagePlanItem | null;
  drawModeActive: boolean;
  setDrawModeActive: (next: boolean) => void;
  drawColor: string;
  setDrawColor: (c: string) => void;
  drawStrokeWidth: number;
  setDrawStrokeWidth: (w: number) => void;
  onAddTextToClipboard: (title: string, text: string) => void;
  onSendOutputToLens: (blob: Blob, filename: string) => void;
  onSendImagesToImageStudio: () => void;
}

export function PdfStudioInspectors({
  controller,
  snapshot,
  activePage,
  drawModeActive,
  setDrawModeActive,
  drawColor: _drawColor,
  setDrawColor,
  drawStrokeWidth,
  setDrawStrokeWidth,
  onAddTextToClipboard,
  onSendOutputToLens,
  onSendImagesToImageStudio,
}: PdfStudioInspectorsProps) {
  const {
    mode,
    documents,
    pages,
    annotations,
    pageNumbers,
    headerFooter,
    watermark,
    metadata,
    compressionConfig,
    compressionResult,
    imagesQueue,
    imagesToPdfConfig,
    toImagesConfig,
    renderedImages,
    textResult,
  } = snapshot;

  const [annotText, setAnnotText] = useState('Approved · Review Note');
  const [annotColor, setAnnotColor] = useState('#7C3AED');
  const [annotScopeAll, setAnnotScopeAll] = useState(false);
  const [sigText, setSigText] = useState('N1 Reviewer');
  const [sigTab, setSigTab] = useState<'drawn' | 'typed' | 'image'>('drawn');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigDrawingRef = useRef(false);

  const selectedCount = pages.filter(p => p.selected).length;

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const sectionHeader = (title: string, desc: string) => (
    <div className="pb-2.5 border-b border-n1-border-subtle">
      <h2 className="text-sm font-bold text-n1-text-primary">{title}</h2>
      <p className="text-[11px] text-n1-text-muted mt-0.5 leading-relaxed">{desc}</p>
    </div>
  );

  return (
    <div className="space-y-4 text-xs">
      {/* 1. ORGANIZE (MERGE, SPLIT, ROTATE, EXTRACT, INSERT BLANK) */}
      {mode === 'organize' && (
        <>
          {sectionHeader(
            'Organize, Merge & Split Pages',
            'Reordering, deleting, rotating, and blank inserts stay non-destructive in session memory until exported.'
          )}

          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
            <div className="font-semibold text-n1-text-primary">
              Selected Pages ({selectedCount} / {pages.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" disabled={selectedCount === 0} onClick={() => controller.rotateSelectedPages(90)}>
                Rotate +90°
              </Button>
              <Button size="sm" variant="secondary" disabled={selectedCount === 0} onClick={() => controller.rotateSelectedPages(-90)}>
                Rotate −90°
              </Button>
              <Button size="sm" variant="secondary" disabled={selectedCount === 0} onClick={() => controller.rotateSelectedPages(180)}>
                180°
              </Button>
              <Button size="sm" variant="ghost" disabled={selectedCount === 0} onClick={() => controller.extractSelectedPagesOnly()}>
                Keep Selected Only
              </Button>
              <Button size="sm" variant="danger" disabled={selectedCount === 0} onClick={() => controller.deleteSelectedPages()}>
                Delete Selected
              </Button>
            </div>
          </div>

          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
            <div className="font-semibold text-n1-text-primary">Insert Blank Page After Active</div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => controller.insertBlankPageAfter(activePage?.id ?? null, 'match')}>
                + Match Active
              </Button>
              <Button size="sm" variant="ghost" onClick={() => controller.insertBlankPageAfter(activePage?.id ?? null, 'a4')}>
                + A4
              </Button>
              <Button size="sm" variant="ghost" onClick={() => controller.insertBlankPageAfter(activePage?.id ?? null, 'letter')}>
                + Letter
              </Button>
            </div>
          </div>

          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
            <div className="font-semibold text-n1-text-primary">Split Document & ZIP Export</div>
            <label htmlFor="pdf-split-expr" className="block text-[11px] text-n1-text-secondary">
              Semicolon-separated groups (e.g. 1-2; 3-4)
            </label>
            <input
              id="pdf-split-expr"
              type="text"
              value={snapshot.splitExpr}
              onChange={e => controller.setSplitExpr(e.target.value)}
              className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface font-mono"
            />
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="primary"
                disabled={pages.length === 0 || snapshot.isBusy}
                onClick={() => void controller.runSplitToZip('custom-ranges')}
              >
                Split by Ranges (ZIP)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={pages.length === 0 || snapshot.isBusy}
                onClick={() => void controller.runSplitToZip('every-page')}
              >
                Split Every Page ({pages.length})
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={selectedCount === 0 || snapshot.isBusy}
                onClick={() => void controller.runSplitToZip('selected-only')}
              >
                Extract Selected ZIP
              </Button>
            </div>
            {snapshot.splitResult && (
              <div className="pt-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-n1-success-text">
                  {snapshot.splitResult.partCount} PDF part(s) ready
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadBlob(
                      snapshot.splitResult!.archiveBlob,
                      snapshot.splitResult!.archiveFilename
                    )
                  }
                >
                  Download Split ZIP
                </Button>
              </div>
            )}
          </div>

          {documents.some(d => d.safety.warnings.length > 0) && (
            <div className="p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft/40 space-y-1 text-[11px] text-n1-warning-text">
              <div className="font-bold">Preservation & Safety Notices</div>
              {documents.flatMap(d =>
                d.safety.warnings.map((w, wi) => (
                  <p key={`${d.id}_${wi}`}>• {d.name}: {w}</p>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* 2. IMAGES -> PDF */}
      {mode === 'images-to-pdf' && (
        <>
          {sectionHeader(
            'Images to Multi-Page PDF',
            'Supports JPG, PNG, WebP, BMP, HEIC/HEIF & SVG cleanly locally. Load result directly into Studio or download.'
          )}
          <div>
            <label
              htmlFor="pdf-studio-img-input"
              className="flex items-center justify-center min-h-[42px] px-3 rounded-xl border border-dashed border-n1-accent-border bg-n1-accent-soft/40 text-n1-accent-text font-semibold cursor-pointer"
            >
              + Add Images ({imagesQueue.length} queued)
            </label>
            <input
              id="pdf-studio-img-input"
              type="file"
              multiple
              accept="image/*,.heic,.heif,.svg"
              className="hidden"
              onChange={e => {
                if (e.target.files) void controller.importImagesForPdf(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {imagesQueue.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {imagesQueue.map((img, idx) => (
                <div key={img.id} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-[11px]">
                  <span className="truncate flex-1">{idx + 1}. {img.name} ({img.width}×{img.height})</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => controller.moveImageInPdfQueue(img.id, 'up')} className="px-1 border border-n1-border rounded cursor-pointer">↑</button>
                    <button type="button" onClick={() => controller.moveImageInPdfQueue(img.id, 'down')} className="px-1 border border-n1-border rounded cursor-pointer">↓</button>
                    <button type="button" onClick={() => controller.removeImageFromPdfQueue(img.id)} className="text-n1-danger-text px-1 cursor-pointer">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="imgpdf-size" className="block text-[11px] text-n1-text-secondary mb-1">Page Size</label>
              <select
                id="imgpdf-size"
                value={imagesToPdfConfig.pageSize}
                onChange={e => controller.setImagesToPdfConfig({ pageSize: e.target.value as typeof imagesToPdfConfig.pageSize })}
                className="w-full min-h-[38px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised"
              >
                <option value="a4">A4 (595×842 pt)</option>
                <option value="letter">Letter (612×792 pt)</option>
                <option value="fit">Original Image Size</option>
                <option value="custom">Custom Dimensions</option>
              </select>
            </div>
            <div>
              <label htmlFor="imgpdf-orient" className="block text-[11px] text-n1-text-secondary mb-1">Orientation</label>
              <select
                id="imgpdf-orient"
                value={imagesToPdfConfig.orientation}
                onChange={e => controller.setImagesToPdfConfig({ orientation: e.target.value as typeof imagesToPdfConfig.orientation })}
                className="w-full min-h-[38px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised"
              >
                <option value="auto">Auto</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
          </div>

          {imagesToPdfConfig.pageSize === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="imgpdf-cw" className="block text-[11px] mb-1">Width (pt)</label>
                <input
                  id="imgpdf-cw"
                  type="number"
                  min={72}
                  max={3000}
                  value={imagesToPdfConfig.customWidthPt}
                  onChange={e => controller.setImagesToPdfConfig({ customWidthPt: Number(e.target.value) || 595 })}
                  className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface font-mono"
                />
              </div>
              <div>
                <label htmlFor="imgpdf-ch" className="block text-[11px] mb-1">Height (pt)</label>
                <input
                  id="imgpdf-ch"
                  type="number"
                  min={72}
                  max={3000}
                  value={imagesToPdfConfig.customHeightPt}
                  onChange={e => controller.setImagesToPdfConfig({ customHeightPt: Number(e.target.value) || 842 })}
                  className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="imgpdf-margin" className="block text-[11px] text-n1-text-secondary mb-1">Margin (pt)</label>
              <input
                id="imgpdf-margin"
                type="number"
                min={0}
                max={120}
                value={imagesToPdfConfig.marginPt}
                onChange={e => controller.setImagesToPdfConfig({ marginPt: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full min-h-[36px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised font-mono"
              />
            </div>
            <div>
              <label htmlFor="imgpdf-bg" className="block text-[11px] text-n1-text-secondary mb-1">Page Background</label>
              <input
                id="imgpdf-bg"
                type="color"
                value={imagesToPdfConfig.backgroundHex}
                onChange={e => controller.setImagesToPdfConfig({ backgroundHex: e.target.value })}
                className="w-full h-[36px] rounded border border-n1-border bg-transparent cursor-pointer"
              />
            </div>
          </div>

          <Button
            variant="primary"
            disabled={imagesQueue.length === 0 || snapshot.isBusy}
            onClick={() => void controller.runBuildPdfFromImages(true)}
          >
            Build & Open PDF ({imagesQueue.length} Images)
          </Button>
        </>
      )}

      {/* 3. PDF -> IMAGES */}
      {mode === 'pdf-to-images' && (
        <>
          {sectionHeader(
            'Render PDF Pages to Images',
            'Converts selected pages at calibrated DPI directly onto verified PNG, JPEG, or WebP rasters.'
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="p2i-fmt" className="block text-[11px] text-n1-text-secondary mb-1">Image Format</label>
              <select
                id="p2i-fmt"
                value={toImagesConfig.format}
                onChange={e => controller.setToImagesConfig({ format: e.target.value as 'png' | 'jpeg' | 'webp' })}
                className="w-full min-h-[38px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised"
              >
                <option value="png">PNG (Lossless)</option>
                <option value="jpeg">JPEG (Compact)</option>
                <option value="webp">WebP (Modern)</option>
              </select>
            </div>
            <div>
              <label htmlFor="p2i-dpi" className="block text-[11px] text-n1-text-secondary mb-1">Resolution (DPI)</label>
              <select
                id="p2i-dpi"
                value={toImagesConfig.dpi}
                onChange={e => controller.setToImagesConfig({ dpi: Number(e.target.value) as 72 | 150 | 200 | 300 })}
                className="w-full min-h-[38px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised font-mono"
              >
                <option value={72}>72 DPI (Screen)</option>
                <option value={150}>150 DPI (Standard)</option>
                <option value={200}>200 DPI (Sharp)</option>
                <option value={300}>300 DPI (Print Cap≤3600px)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="p2i-scope" className="block text-[11px] text-n1-text-secondary mb-1">Page Scope</label>
            <select
              id="p2i-scope"
              value={toImagesConfig.scope}
              onChange={e => controller.setToImagesConfig({ scope: e.target.value as 'all' | 'selected' | 'range' })}
              className="w-full min-h-[38px] px-2 rounded-lg border border-n1-border bg-n1-surface-raised"
            >
              <option value="all">All Pages ({pages.length})</option>
              <option value="selected">Selected Pages ({selectedCount})</option>
              <option value="range">Custom Range</option>
            </select>
          </div>

          {toImagesConfig.scope === 'range' && (
            <input
              type="text"
              value={toImagesConfig.pageRangeExpr}
              onChange={e => controller.setToImagesConfig({ pageRangeExpr: e.target.value })}
              placeholder="e.g. 1-3, 5"
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-n1-border bg-n1-surface font-mono"
            />
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={pages.length === 0 || snapshot.isBusy}
              onClick={() => void controller.runRenderPagesToImages()}
            >
              Render Pages to {toImagesConfig.format.toUpperCase()}
            </Button>
            {renderedImages.length > 0 && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const filesMap: Record<string, Uint8Array> = {};
                    for (const item of renderedImages) {
                      filesMap[item.filename] = new Uint8Array(await item.blob.arrayBuffer());
                    }
                    const zip = zipSync(filesMap, { level: 1 });
                    downloadBlob(
                      new Blob([Uint8Array.from(zip)], { type: 'application/zip' }),
                      `pdf_pages_${toImagesConfig.format}.zip`
                    );
                  }}
                >
                  Download ZIP ({renderedImages.length})
                </Button>
                <Button variant="ghost" size="sm" onClick={onSendImagesToImageStudio}>
                  Open in Image Studio →
                </Button>
              </>
            )}
          </div>

          {renderedImages.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {renderedImages.map(ri => (
                <div key={ri.filename} className="p-2 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold truncate">{ri.filename}</div>
                    <div className="text-n1-text-muted font-mono">
                      {ri.width}×{ri.height}px · {(ri.byteSize / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => downloadBlob(ri.blob, ri.filename)}>
                    Save
                  </Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* 4. EXTRACT EMBEDDED TEXT */}
      {mode === 'extract-text' && (
        <>
          {sectionHeader(
            'Embedded Text Extraction (Non-OCR)',
            'Extracts native embedded PDF text layers. Scanned/image-only pages are detected and reported cleanly; open Local OCR Studio (/studio/ocr) for raster recognition.'
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={pages.length === 0 || snapshot.isBusy}
              onClick={() => void controller.runExtractEmbeddedText(false)}
            >
              Extract Whole PDF ({pages.length}p)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={selectedCount === 0 || snapshot.isBusy}
              onClick={() => void controller.runExtractEmbeddedText(true)}
            >
              Extract Selected ({selectedCount}p)
            </Button>
          </div>

          {textResult && (
            <div className="space-y-2.5">
              <div className="p-2.5 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle font-mono text-[11px] space-y-1">
                <div>Evaluated: {textResult.totalPagesEvaluated} page(s) · {textResult.totalChars.toLocaleString()} chars</div>
                {textResult.scannedPagesCount > 0 && (
                  <div className="text-n1-warning-text font-sans">{textResult.ocrNote}</div>
                )}
              </div>

              <textarea
                readOnly
                rows={7}
                aria-label="Extracted PDF text preview"
                value={textResult.plainText}
                className="w-full p-2.5 rounded-xl border border-n1-border bg-n1-surface font-mono text-[11px] text-n1-text-primary"
              />

              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadBlob(
                      new Blob([textResult.plainText], { type: 'text/plain;charset=utf-8' }),
                      `${textResult.documentName}.extracted.txt`
                    )
                  }
                >
                  Save .TXT
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadBlob(
                      new Blob([textResult.jsonReport], { type: 'application/json' }),
                      `${textResult.documentName}.extracted.json`
                    )
                  }
                >
                  Save .JSON
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onAddTextToClipboard(`PDF Text: ${textResult.documentName}`, textResult.plainText)}
                >
                  + Shelf Text
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* 5. COMPRESS & OPTIMIZE */}
      {mode === 'compress' && (
        <>
          {sectionHeader(
            'Genuine PDF Optimization & Recompression',
            'Choose lossless structural compaction (preserves text/vectors) or opt-in JPEG raster recompression.'
          )}
          <div className="space-y-2">
            <label className="flex items-start gap-2 p-2.5 rounded-xl border border-n1-border bg-n1-surface-raised cursor-pointer">
              <input
                type="radio"
                name="pdf-comp-mode"
                checked={compressionConfig.mode === 'lossless-structural'}
                onChange={() => controller.setCompressionConfig({ mode: 'lossless-structural' })}
                className="mt-0.5"
              />
              <span>
                <strong className="text-n1-text-primary">Lossless Object-Stream Optimization (Default)</strong>
                <span className="block text-[11px] text-n1-text-muted">
                  Preserves selectable text, crisp vectors, and native resolution cleanly.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 p-2.5 rounded-xl border border-n1-border bg-n1-surface-raised cursor-pointer">
              <input
                type="radio"
                name="pdf-comp-mode"
                checked={compressionConfig.mode === 'rasterized-recompress'}
                onChange={() => controller.setCompressionConfig({ mode: 'rasterized-recompress' })}
                className="mt-0.5"
              />
              <span>
                <strong className="text-n1-warning-text">Opt-In Raster Image Recompression</strong>
                <span className="block text-[11px] text-n1-text-muted">
                  Converts every page into a compressed JPEG image at selected DPI; selectable text will not remain selectable.
                </span>
              </span>
            </label>
          </div>

          {compressionConfig.mode === 'rasterized-recompress' && (
            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
              <div>
                <label htmlFor="comp-dpi" className="block text-[11px] mb-1">Raster DPI</label>
                <select
                  id="comp-dpi"
                  value={compressionConfig.rasterDpi}
                  onChange={e => controller.setCompressionConfig({ rasterDpi: Number(e.target.value) as 72 | 110 | 150 | 200 })}
                  className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface font-mono"
                >
                  <option value={72}>72 DPI (Smallest)</option>
                  <option value={110}>110 DPI (Web)</option>
                  <option value={150}>150 DPI (Balanced)</option>
                  <option value={200}>200 DPI (High Detail)</option>
                </select>
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>JPEG Quality</span>
                  <span className="font-mono">{compressionConfig.jpegQuality}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={95}
                  value={compressionConfig.jpegQuality}
                  onChange={e => controller.setCompressionConfig({ jpegQuality: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          <Button
            variant="primary"
            disabled={pages.length === 0 || snapshot.isBusy}
            onClick={() => void controller.runCompressPdf()}
          >
            Optimize PDF Now ({pages.length} Pages)
          </Button>

          {compressionResult && (
            <div className="p-3 rounded-xl border border-n1-border bg-n1-surface-recessed space-y-1.5 font-mono text-[11px]">
              <div>Original: {(compressionResult.originalBytes / 1024).toFixed(1)} KB</div>
              <div>Output: {(compressionResult.outputBytes / 1024).toFixed(1)} KB</div>
              <div>
                Delta:{' '}
                <strong className={compressionResult.increasedSize ? 'text-n1-warning-text' : 'text-n1-success-text'}>
                  {compressionResult.increasedSize
                    ? `+${Math.abs(compressionResult.percentSaved)}% larger`
                    : `-${compressionResult.percentSaved}% saved`}
                </strong>
              </div>
              <div>Selectable Text: {compressionResult.preservedSelectableText ? 'Preserved' : 'Rasterized (Images)'}</div>
              <p className="font-sans text-n1-text-muted pt-1">{compressionResult.note}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Button size="sm" variant="primary" onClick={() => downloadBlob(compressionResult.outputBlob, compressionResult.filename)}>
                  Download Optimized PDF
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onSendOutputToLens(compressionResult.outputBlob, compressionResult.filename)}>
                  Inspect in N1 Lens →
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* 6. ANNOTATE, STAMPS, WATERMARKS & VISUAL SIGNATURES */}
      {mode === 'annotate' && (
        <>
          {sectionHeader(
            'Annotations, Stamps & Visual Signatures',
            'Overlaid overlays transform cleanly across zoom & page rotation. Overlays are not permanent redactions or PKI certificate signatures.'
          )}

          {/* Text / Highlight / Box Overlays */}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
            <div className="font-semibold text-n1-text-primary">Quick Overlay Tools</div>
            <input
              type="text"
              value={annotText}
              onChange={e => setAnnotText(e.target.value)}
              aria-label="Annotation overlay text"
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-n1-border bg-n1-surface"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input type="checkbox" checked={annotScopeAll} onChange={e => setAnnotScopeAll(e.target.checked)} />
                <span>Apply to all pages</span>
              </label>
              <input
                type="color"
                aria-label="Annotation color"
                value={annotColor}
                onChange={e => {
                  setAnnotColor(e.target.value);
                  setDrawColor(e.target.value);
                }}
                className="w-8 h-7 rounded border border-n1-border bg-transparent cursor-pointer"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={!activePage}
                onClick={() =>
                  activePage &&
                  controller.addAnnotation({
                    targetPageId: annotScopeAll ? 'all' : activePage.id,
                    kind: 'text',
                    x: 0.08,
                    y: 0.12,
                    width: 0.45,
                    height: 0.08,
                    colorHex: annotColor,
                    opacity: 0.95,
                    text: annotText || 'Note',
                    fontSizePt: 15,
                  })
                }
              >
                + Text Note
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!activePage}
                onClick={() =>
                  activePage &&
                  controller.addAnnotation({
                    targetPageId: annotScopeAll ? 'all' : activePage.id,
                    kind: 'highlight',
                    x: 0.1,
                    y: 0.25,
                    width: 0.55,
                    height: 0.05,
                    colorHex: '#FACC15',
                    opacity: 0.35,
                  })
                }
              >
                + Highlight
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!activePage}
                onClick={() =>
                  activePage &&
                  controller.addAnnotation({
                    targetPageId: annotScopeAll ? 'all' : activePage.id,
                    kind: 'rect',
                    x: 0.12,
                    y: 0.35,
                    width: 0.35,
                    height: 0.12,
                    colorHex: annotColor,
                    opacity: 0.9,
                    strokeWidthPt: 2.5,
                  })
                }
              >
                + Frame Box
              </Button>
              <Button
                size="sm"
                variant={drawModeActive ? 'primary' : 'ghost'}
                disabled={!activePage}
                onClick={() => setDrawModeActive(!drawModeActive)}
              >
                {drawModeActive ? 'Ink Pen ON' : 'Ink Pen OFF'}
              </Button>
            </div>
            {drawModeActive && (
              <div className="flex items-center gap-2 pt-1 text-[11px]">
                <span>Stroke: {drawStrokeWidth}pt</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={drawStrokeWidth}
                  onChange={e => setDrawStrokeWidth(Number(e.target.value))}
                  className="flex-1"
                />
              </div>
            )}
          </div>

          {/* Visual Signatures */}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
            <div className="font-semibold text-n1-text-primary">Visual Signature</div>
            <p className="text-[10px] text-n1-warning-text leading-snug">
              Visual signature overlay only — distinct from PKI certificate-backed digital signatures. Editing invalidates existing digital signatures.
            </p>
            <div className="grid grid-cols-3 gap-1">
              {(['drawn', 'typed', 'image'] as const).map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSigTab(st)}
                  className={`py-1 rounded border text-[11px] capitalize cursor-pointer ${
                    sigTab === st
                      ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                      : 'bg-n1-surface border-n1-border-subtle'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {sigTab === 'drawn' && (
              <div className="space-y-1.5">
                <canvas
                  ref={sigCanvasRef}
                  width={260}
                  height={84}
                  onPointerDown={e => {
                    const c = sigCanvasRef.current;
                    if (!c) return;
                    sigDrawingRef.current = true;
                    const r = c.getBoundingClientRect();
                    const ctx = c.getContext('2d');
                    if (!ctx) return;
                    ctx.strokeStyle = '#0F172A';
                    ctx.lineWidth = 2.5;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                  }}
                  onPointerMove={e => {
                    if (!sigDrawingRef.current || !sigCanvasRef.current) return;
                    const c = sigCanvasRef.current;
                    const r = c.getBoundingClientRect();
                    const ctx = c.getContext('2d');
                    if (!ctx) return;
                    ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                    ctx.stroke();
                  }}
                  onPointerUp={() => {
                    sigDrawingRef.current = false;
                  }}
                  className="w-full h-20 rounded-lg border border-n1-border bg-white touch-none cursor-crosshair"
                />
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!activePage}
                    onClick={() => {
                      const c = sigCanvasRef.current;
                      if (!c || !activePage) return;
                      const dataUrl = c.toDataURL('image/png');
                      controller.addAnnotation({
                        targetPageId: activePage.id,
                        kind: 'signature',
                        x: 0.62,
                        y: 0.82,
                        width: 0.3,
                        height: 0.1,
                        colorHex: '#0F172A',
                        opacity: 0.95,
                        signatureKind: 'drawn',
                        signatureImageDataUrl: dataUrl,
                      });
                    }}
                  >
                    Place Drawn Sig
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const c = sigCanvasRef.current;
                      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                    }}
                  >
                    Clear Pad
                  </Button>
                </div>
              </div>
            )}

            {sigTab === 'typed' && (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={sigText}
                  onChange={e => setSigText(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-lg border border-n1-border bg-n1-surface italic font-serif"
                />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!activePage || !sigText.trim()}
                  onClick={() =>
                    activePage &&
                    controller.addAnnotation({
                      targetPageId: activePage.id,
                      kind: 'signature',
                      x: 0.62,
                      y: 0.84,
                      width: 0.3,
                      height: 0.08,
                      colorHex: '#0F172A',
                      opacity: 0.95,
                      text: sigText.trim(),
                      fontSizePt: 20,
                      signatureKind: 'typed',
                    })
                  }
                >
                  Place Typed Sig
                </Button>
              </div>
            )}

            {sigTab === 'image' && (
              <div>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={async e => {
                    const f = e.target.files?.[0];
                    if (!f || !activePage) return;
                    const bytes = new Uint8Array(await f.arrayBuffer());
                    const dataUrl = URL.createObjectURL(f);
                    controller.addAnnotation({
                      targetPageId: activePage.id,
                      kind: 'signature',
                      x: 0.62,
                      y: 0.82,
                      width: 0.3,
                      height: 0.1,
                      colorHex: '#0F172A',
                      opacity: 0.95,
                      signatureKind: 'image',
                      signatureImageBytes: bytes,
                      signatureImageDataUrl: dataUrl,
                    });
                    e.target.value = '';
                  }}
                  className="text-[11px]"
                />
              </div>
            )}
          </div>

          {/* Page Numbers, Header/Footer & Watermarks */}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2.5">
            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={pageNumbers.enabled}
                onChange={e => controller.setPageNumbers({ enabled: e.target.checked })}
              />
              <span>Add Page Numbers ({pageNumbers.format})</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={headerFooter.enabled}
                onChange={e => controller.setHeaderFooter({ enabled: e.target.checked })}
              />
              <span>Add Running Header / Footer</span>
            </label>
            {headerFooter.enabled && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  placeholder="Header text"
                  value={headerFooter.headerText}
                  onChange={e => controller.setHeaderFooter({ headerText: e.target.value })}
                  className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface"
                />
                <input
                  type="text"
                  placeholder="Footer text"
                  value={headerFooter.footerText}
                  onChange={e => controller.setHeaderFooter({ footerText: e.target.value })}
                  className="px-2 py-1.5 rounded border border-n1-border bg-n1-surface"
                />
              </div>
            )}

            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={watermark.enabled}
                onChange={e => controller.setWatermark({ enabled: e.target.checked })}
              />
              <span>Add Text / Image Watermark</span>
            </label>
            {watermark.enabled && (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={watermark.text}
                  onChange={e => controller.setWatermark({ text: e.target.value })}
                  className="w-full px-2 py-1.5 rounded border border-n1-border bg-n1-surface"
                />
                <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={watermark.tiled}
                    onChange={e => controller.setWatermark({ tiled: e.target.checked })}
                  />
                  <span>Tile watermark across page</span>
                </label>
              </div>
            )}
          </div>

          {annotations.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold text-n1-text-secondary">
                Staged Overlays ({annotations.length})
              </div>
              {annotations.map(a => (
                <div key={a.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-n1-border-subtle bg-n1-surface text-[11px]">
                  <span className="truncate capitalize">{a.kind}: {a.text || a.signatureKind || 'overlay'}</span>
                  <button
                    type="button"
                    onClick={() => controller.removeAnnotation(a.id)}
                    className="text-n1-danger-text cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* 7. METADATA & SAFETY */}
      {mode === 'metadata' && (
        <>
          {sectionHeader(
            'Metadata Scrubbing & Safety Audit',
            'Inspect document security flags, edit PDF metadata fields, or strip identifying info fields cleanly on export.'
          )}

          <label className="flex items-start gap-2 p-2.5 rounded-xl border border-n1-border bg-n1-surface-raised cursor-pointer">
            <input
              type="checkbox"
              checked={metadata.stripAll}
              onChange={e => controller.setMetadata({ stripAll: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="text-n1-text-primary">Strip All Info Metadata on Export</strong>
              <span className="block text-[11px] text-n1-text-muted">
                Clears Title, Author, Subject, Keywords, Creator, and Producer tags before saving.
              </span>
            </span>
          </label>

          {!metadata.stripAll && (
            <div className="space-y-2">
              {(['title', 'author', 'subject', 'keywords'] as const).map(field => (
                <div key={field}>
                  <label htmlFor={`pdf-meta-${field}`} className="block text-[11px] capitalize text-n1-text-secondary mb-0.5">
                    {field}
                  </label>
                  <input
                    id={`pdf-meta-${field}`}
                    type="text"
                    value={metadata.fields[field]}
                    onChange={e =>
                      controller.setMetadata({
                        updateOnExport: true,
                        fields: { ...metadata.fields, [field]: e.target.value },
                      })
                    }
                    className="w-full min-h-[36px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
                  />
                </div>
              ))}
            </div>
          )}

          {documents.length > 0 && (
            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-1 font-mono text-[11px]">
              <div className="font-sans font-semibold text-n1-text-primary mb-1">Security & Structure Scan</div>
              {documents.map(doc => (
                <div key={doc.id} className="space-y-0.5 border-b border-n1-border-subtle pb-1.5 last:border-none">
                  <div className="font-bold truncate">{doc.name} ({doc.pageCount}p)</div>
                  <div>Encrypted: {doc.isEncrypted ? 'Yes' : 'No'} · JS: {doc.safety.hasEmbeddedJavaScript ? 'Detected (Disabled)' : 'None'}</div>
                  <div>OpenAction: {doc.safety.hasOpenAction ? 'Blocked' : 'No'} · Signatures: {doc.safety.hasDigitalSignatures ? 'Present' : 'No'}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
