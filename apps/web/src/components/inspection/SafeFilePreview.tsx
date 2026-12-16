'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import type { InspectedFileRecord } from '../../lib/inspection/types';
import { formatBytes } from '../../lib/utils';

const TEXT_CHUNK_STEP = 128 * 1024;
const MAX_PREVIEW_TEXT_BYTES = 1024 * 1024;

export function SafeFilePreview({ item }: { item: InspectedFileRecord }) {
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [checkerboard, setCheckerboard] = useState<boolean>(true);
  const [textContent, setTextContent] = useState<string>('');
  const [textLimit, setTextLimit] = useState<number>(TEXT_CHUNK_STEP);
  const [imgError, setImgError] = useState<boolean>(false);
  const [heicPreviewBlob, setHeicPreviewBlob] = useState<Blob | null>(null);
  const [decodingHeic, setDecodingHeic] = useState<boolean>(false);

  const isTextLike =
    item.detection.category === 'text' ||
    item.detection.category === 'data' ||
    item.detection.formatId === 'html' ||
    item.detection.formatId === 'svg';

  useEffect(() => {
    setZoomPct(100);
    setImgError(false);
    setHeicPreviewBlob(null);
    setTextLimit(TEXT_CHUNK_STEP);
  }, [item.id]);

  // Bounded image/media ObjectURL lifecycle (revoked immediately on unmount/change)
  useEffect(() => {
    const sourceBlob: Blob | null =
      heicPreviewBlob ??
      (item.detection.category === 'image' ||
      item.detection.category === 'audio' ||
      item.detection.category === 'video'
        ? item.file
        : null);

    if (!sourceBlob) {
      setObjectUrl('');
      return;
    }

    const url = URL.createObjectURL(sourceBlob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [item.id, item.file, item.detection.category, heicPreviewBlob]);

  // Bounded text slice reader
  useEffect(() => {
    if (!isTextLike) {
      setTextContent('');
      return;
    }
    let cancelled = false;
    const bounded = Math.min(item.size, textLimit, MAX_PREVIEW_TEXT_BYTES);
    item.file
      .slice(0, bounded)
      .arrayBuffer()
      .then(buf => {
        if (cancelled) return;
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buf));
        setTextContent(decoded);
      })
      .catch(() => {
        if (!cancelled) setTextContent('');
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, item.file, item.size, isTextLike, textLimit]);

  const handleDecodeHeicPreview = async () => {
    setDecodingHeic(true);
    try {
      const mod = await import('heic-to/csp');
      const converted = await mod.heicTo({
        blob: item.file,
        type: 'image/jpeg',
        quality: 0.85,
      });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      if (blob) {
        setHeicPreviewBlob(blob);
        setImgError(false);
      }
    } catch {
      setImgError(true);
    } finally {
      setDecodingHeic(false);
    }
  };

  if (item.detection.category === 'image') {
    const isHeic = item.detection.formatId === 'heic';
    const isSvg = item.detection.formatId === 'svg';

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono text-n1-text-muted">Zoom:</span>
            <button
              type="button"
              onClick={() => setZoomPct(z => Math.max(50, z - 25))}
              aria-label="Zoom out preview"
              className="min-h-[32px] px-2 rounded border border-n1-border bg-n1-surface-raised text-n1-text-primary cursor-pointer focus-ring"
            >
              -
            </button>
            <span className="font-mono text-n1-text-primary w-12 text-center">{zoomPct}%</span>
            <button
              type="button"
              onClick={() => setZoomPct(z => Math.min(200, z + 25))}
              aria-label="Zoom in preview"
              className="min-h-[32px] px-2 rounded border border-n1-border bg-n1-surface-raised text-n1-text-primary cursor-pointer focus-ring"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoomPct(100)}
              className="min-h-[32px] px-2 rounded border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary cursor-pointer focus-ring"
            >
              Fit
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCheckerboard(v => !v)}
            className="min-h-[32px] px-2.5 rounded border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary cursor-pointer focus-ring"
          >
            Transparency Grid: {checkerboard ? 'On' : 'Off'}
          </button>
        </div>

        <div
          className="relative rounded-xl border border-n1-border overflow-auto max-h-[380px] min-h-[220px] flex items-center justify-center p-4"
          style={
            checkerboard
              ? {
                  backgroundImage:
                    'linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)',
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                }
              : undefined
          }
        >
          {objectUrl && !imgError ? (
            <img
              src={objectUrl}
              alt={item.name}
              onError={() => setImgError(true)}
              style={{ width: zoomPct === 100 ? 'auto' : `${zoomPct}%` }}
              className="max-h-[340px] max-w-full object-contain rounded shadow-sm"
            />
          ) : (
            <div className="text-center space-y-3 p-4">
              <p className="text-xs font-medium text-n1-text-secondary">
                {isHeic
                  ? 'Native HEIC browser rendering unavailable in this engine.'
                  : 'Image preview could not be decoded natively in browser.'}
              </p>
              {isHeic && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={decodingHeic}
                  onClick={handleDecodeHeicPreview}
                >
                  {decodingHeic ? 'Decoding via libheif WASM...' : 'Decode Local HEIC Preview'}
                </Button>
              )}
            </div>
          )}
        </div>

        {isSvg && (
          <div className="rounded-lg border border-n1-warning-border bg-n1-warning-soft px-3 py-2 text-[11px] text-n1-warning-text">
            SVG markup is isolated inside a sandboxed &lt;img&gt; preview — embedded SVG scripts are never executed.
          </div>
        )}
      </div>
    );
  }

  if (item.detection.category === 'audio' && objectUrl) {
    return (
      <div className="p-6 rounded-xl border border-n1-border bg-n1-surface-recessed space-y-3">
        <p className="text-xs font-mono text-n1-text-secondary">
          Local Audio Preview (autoplay disabled)
        </p>
        <audio
          key={item.id}
          controls
          preload="metadata"
          autoPlay={false}
          src={objectUrl}
          className="w-full"
        />
      </div>
    );
  }

  if (item.detection.category === 'video' && objectUrl) {
    return (
      <div className="rounded-xl border border-n1-border bg-n1-surface-recessed p-3 space-y-2">
        <video
          key={item.id}
          controls
          preload="metadata"
          autoPlay={false}
          src={objectUrl}
          className="w-full max-h-[340px] rounded-lg bg-black/40"
        />
        <p className="text-[11px] font-mono text-n1-text-muted">
          Native browser media container preview • External codecs (FFmpeg) are intentionally not loaded here.
        </p>
      </div>
    );
  }

  if (item.detection.formatId === 'pdf') {
    return (
      <div className="p-5 rounded-xl border border-n1-border bg-n1-surface-recessed space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-n1-text-primary">
              Safe PDF Metadata Mode
            </p>
            <p className="text-xs text-n1-text-secondary mt-0.5">
              {item.pdf?.isEncrypted
                ? 'Encrypted PDF detected — N1 Lens does not attempt password bypass.'
                : `PDF v${item.pdf?.pdfVersion ?? '?'} • ${item.pdf?.pageCount ?? 'Unknown'} page(s) inspected locally without executing scripts.`}
            </p>
          </div>
          <span className="text-[11px] font-mono px-2 py-1 rounded bg-n1-surface border border-n1-border-subtle text-n1-text-muted">
            Full PDF Studio: Phase 09
          </span>
        </div>
        {item.pdf?.hasJavaScriptMarkers && (
          <div className="p-2.5 rounded-lg border border-n1-warning-border bg-n1-warning-soft text-xs text-n1-warning-text">
            Warning: File contains raw PDF /JavaScript or /JS object markers (never executed by N1 Lens).
          </div>
        )}
      </div>
    );
  }

  if (item.archive) {
    return (
      <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
        <div className="px-4 py-2.5 bg-n1-surface-raised border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-n1-text-primary">
            Bounded Archive Directory ({item.archive.entryCount ?? '?'} entries)
          </span>
          <span className="font-mono text-n1-text-muted">
            Uncompressed: {formatBytes(item.archive.totalUncompressedBytes)}
          </span>
        </div>

        {(item.archive.bombRisk || item.archive.unsafePathsCount > 0) && (
          <div className="m-3 p-3 rounded-lg border border-n1-error-border bg-n1-error-soft text-xs text-n1-error-text space-y-1">
            {item.archive.bombRisk && (
              <p>High compression ratio detected — archive extraction blocked to prevent memory exhaustion.</p>
            )}
            {item.archive.unsafePathsCount > 0 && (
              <p>Detected {item.archive.unsafePathsCount} path(s) containing traversal segments (`..` or absolute root).</p>
            )}
          </div>
        )}

        {item.archive.entries.length > 0 ? (
          <div className="max-h-64 overflow-auto divide-y divide-n1-border-subtle font-mono text-xs">
            {item.archive.entries.map((ent, idx) => (
              <div
                key={`${ent.name}_${idx}`}
                className="px-4 py-2 flex items-center justify-between gap-3"
              >
                <span className={ent.unsafePath ? 'text-n1-error-text truncate' : 'text-n1-text-primary truncate'}>
                  {ent.name}
                  {ent.unsafePath ? ' [UNSAFE PATH]' : ''}
                </span>
                <span className="text-n1-text-muted shrink-0">
                  {formatBytes(ent.uncompressedBytes)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-4 text-xs text-n1-text-secondary">
            {item.archive.note || 'Archive header verified without expanding entries.'}
          </p>
        )}
      </div>
    );
  }

  if (isTextLike) {
    const lines = textContent.split(/\r\n|\n|\r/);
    const isTruncated = item.size > Math.min(textLimit, MAX_PREVIEW_TEXT_BYTES);
    const canLoadMore = isTruncated && textLimit < MAX_PREVIEW_TEXT_BYTES;

    return (
      <div className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden">
        <div className="px-4 py-2 bg-n1-surface-raised border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-n1-text-muted">
          <span>
            Safe Plain-Text Source • {lines.length} shown line(s)
            {item.text?.bom && item.text.bom !== 'none' ? ` • ${item.text.bom} BOM` : ''}
          </span>
          {isTruncated && (
            <div className="flex items-center gap-2">
              <span className="text-n1-warning-text">
                Sampled ({formatBytes(Math.min(item.size, textLimit))} / {formatBytes(item.size)})
              </span>
              {canLoadMore && (
                <button
                  type="button"
                  onClick={() => setTextLimit(v => Math.min(MAX_PREVIEW_TEXT_BYTES, v + TEXT_CHUNK_STEP))}
                  className="px-2 py-0.5 rounded bg-n1-surface border border-n1-border text-n1-accent-text hover:underline cursor-pointer"
                >
                  Load +128 KB
                </button>
              )}
            </div>
          )}
        </div>
        <div className="max-h-72 overflow-auto p-3 font-mono text-xs bg-n1-surface-recessed">
          {lines.map((line, i) => (
            <div key={i} className="flex gap-3 leading-5">
              <span className="w-8 text-right select-none text-n1-text-muted shrink-0">
                {i + 1}
              </span>
              <span className="text-n1-text-primary whitespace-pre-wrap break-all">{line}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 rounded-xl border border-n1-border bg-n1-surface-recessed text-center space-y-2">
      <p className="text-sm font-semibold text-n1-text-primary">
        Safe Metadata-Only Preview Mode
      </p>
      <p className="text-xs text-n1-text-secondary max-w-md mx-auto">
        {item.detection.containerNote ||
          `N1 Lens does not render "${item.detection.formatLabel}" content actively in order to avoid executing untrusted markup or external codecs.`}
      </p>
    </div>
  );
}
