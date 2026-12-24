'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '../../ui/Button';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';
import { clipboardStore } from '../../../lib/clipboard/clipboard-store';

// ── 2. Image Compressor ─────────────────────────────────────────────────────
export function ImageCompressorTool() {
  const [file, setFile] = useWorkspaceScopedState<File | null>('compress_file', null);
  const [preview, setPreview] = useState<string>('');
  const [quality, setQuality] = useWorkspaceScopedState<number>('compress_quality', 0.75);
  const [compressedBlob, setCompressedBlob] = useWorkspaceScopedState<Blob | null>('compress_blob', null);
  const [compressedUrl, setCompressedUrl] = useState<string>('');
  const previewRef = useRef<string>('');
  const compressedUrlRef = useRef<string>('');
  previewRef.current = preview;
  compressedUrlRef.current = compressedUrl;

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!compressedBlob) {
      setCompressedUrl('');
      return;
    }
    const url = URL.createObjectURL(compressedBlob);
    setCompressedUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [compressedBlob]);

  const acceptIncomingFile = useCallback(
    (f: File) => {
      setCompressedBlob(null);
      setFile(f);
    },
    [setCompressedBlob, setFile]
  );

  useIncomingToolHandoff('image-compressor', handoff => {
    const f = handoff.files[0];
    if (f) acceptIncomingFile(f);
  });

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) acceptIncomingFile(f);
  };

  useEffect(() => {
    if (!file || !preview) return;
    let cancelled = false;

    const img = new Image();
    img.src = preview;
    img.onload = () => {
      if (cancelled) return;
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        canvas.toBlob(
          blob => {
            canvas.width = 0;
            canvas.height = 0;
            if (cancelled || !blob) return;
            setCompressedBlob(blob);
          },
          'image/jpeg',
          quality
        );
      } else {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    return () => {
      cancelled = true;
    };
  }, [file, preview, quality, setCompressedBlob]);

  const downloadCompressed = () => {
    if (!compressedUrl || !file) return;
    const a = document.createElement('a');
    a.href = compressedUrl;
    a.download = `compressed_${file.name.replace(/\.[^.]+$/, '')}.jpg`;
    a.click();
  };

  const sendToClipboard = () => {
    if (!compressedBlob || !file) return;
    void clipboardStore.addAssetItem({
      blob: compressedBlob,
      filename: `compressed_${file.name.replace(/\.[^.]+$/, '')}.jpg`,
      mimeType: 'image/jpeg',
      source: 'tool-output',
      sourceLabel: 'Image Compressor',
    });
  };

  const originalSize = file ? (file.size / 1024).toFixed(1) : '0';
  const compressedSize = compressedBlob ? (compressedBlob.size / 1024).toFixed(1) : '0';
  const savedPercent =
    file && compressedBlob && file.size > 0
      ? Math.max(0, Math.round(((file.size - compressedBlob.size) / file.size) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {!file ? (
        <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <input
            type="file"
            id="compress-upload"
            accept="image/*"
            onChange={handleSelect}
            className="hidden"
          />
          <label htmlFor="compress-upload" className="cursor-pointer block">
            <div className="w-12 h-12 rounded-xl bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
            </div>
            <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
              Choose an image to compress
            </span>
            <span className="text-xs text-[var(--color-text-muted)] mt-1 block">
              HTML5 Canvas Client-side compression with quality slider
            </span>
          </label>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                Compression Quality: {Math.round(quality * 100)}%
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={sendToClipboard} disabled={!compressedBlob}>
                  + Shelf
                </Button>
                <Button variant="primary" size="sm" onClick={downloadCompressed}>
                  Download Compressed Image
                </Button>
              </div>
            </div>

            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={quality}
              onChange={e => setQuality(Number(e.target.value))}
              className="w-full accent-n1-accent cursor-pointer"
            />

            <div className="grid grid-cols-3 gap-3 pt-2 text-center text-xs font-mono">
              <div className="p-3 rounded-lg bg-n1-surface-raised">
                <span className="text-n1-text-muted block text-[10px]">Original Size</span>
                <span className="text-n1-text-primary font-bold">{originalSize} KB</span>
              </div>
              <div className="p-3 rounded-lg bg-n1-surface-raised">
                <span className="text-n1-text-muted block text-[10px]">Compressed Size</span>
                <span className="text-n1-tools font-bold">{compressedSize} KB</span>
              </div>
              {(() => {
                const origNum = parseFloat(originalSize);
                const compNum = parseFloat(compressedSize);
                const isLarger = Number.isFinite(origNum) && Number.isFinite(compNum) && compNum > origNum;
                const isSame = Number.isFinite(origNum) && Number.isFinite(compNum) && compNum === origNum;
                const diffPct = origNum > 0 ? Math.abs(((compNum - origNum) / origNum) * 100).toFixed(1) : '0';
                const diffKb = (compNum - origNum).toFixed(1);
                return (
                  <div
                    className={`p-3 rounded-lg border ${
                      isLarger
                        ? 'bg-n1-warning-soft border-n1-warning-border'
                        : 'bg-n1-success-soft border-n1-success-border'
                    }`}
                  >
                    <span className={`block text-[10px] ${isLarger ? 'text-n1-warning-text' : 'text-n1-success-text'}`}>
                      {isLarger ? 'Size change' : 'Reduction'}
                    </span>
                    <span className={`font-bold ${isLarger ? 'text-n1-warning-text' : 'text-n1-success-text'}`}>
                      {isLarger
                        ? `This version is larger (+${diffKb} KB, +${diffPct}%)`
                        : isSame
                        ? 'Same size (0%)'
                        : `${savedPercent}% Smaller`}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Side-by-side preview */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-2">
              <span className="text-xs font-semibold text-n1-text-secondary">ORIGINAL</span>
              <img src={preview} alt="Original" className="w-full h-64 object-contain rounded-lg bg-n1-surface-recessed" />
            </div>
            <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface space-y-2">
              <span className="text-xs font-semibold text-n1-tools">COMPRESSED PREVIEW</span>
              <img src={compressedUrl} alt="Compressed" className="w-full h-64 object-contain rounded-lg bg-n1-surface-recessed" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 3. Image Resizer ────────────────────────────────────────────────────────
export function ImageResizerTool() {
  const [file, setFile] = useWorkspaceScopedState<File | null>('resize_file', null);
  const [preview, setPreview] = useState<string>('');
  const [width, setWidth] = useWorkspaceScopedState<number>('resize_w', 0);
  const [height, setHeight] = useWorkspaceScopedState<number>('resize_h', 0);
  const [aspectRatio, setAspectRatio] = useWorkspaceScopedState<number>('resize_ar', 1);
  const [lockAspect, setLockAspect] = useWorkspaceScopedState<boolean>('resize_lock', true);

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const applyIncomingResizeFile = useCallback(
    (f: File) => {
      setFile(f);
      const tempUrl = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        setWidth(img.naturalWidth);
        setHeight(img.naturalHeight);
        setAspectRatio(img.naturalWidth / Math.max(1, img.naturalHeight));
        URL.revokeObjectURL(tempUrl);
      };
      img.onerror = () => URL.revokeObjectURL(tempUrl);
      img.src = tempUrl;
    },
    [setAspectRatio, setFile, setHeight, setWidth]
  );

  useIncomingToolHandoff('image-resizer', handoff => {
    const f = handoff.files[0];
    if (f) applyIncomingResizeFile(f);
  });

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) applyIncomingResizeFile(f);
  };

  const handleWidthChange = (w: number) => {
    setWidth(w);
    if (lockAspect && aspectRatio) {
      setHeight(Math.round(w / aspectRatio));
    }
  };

  const handleHeightChange = (h: number) => {
    setHeight(h);
    if (lockAspect && aspectRatio) {
      setWidth(Math.round(h * aspectRatio));
    }
  };

  const setScale = (pct: number) => {
    if (!preview) return;
    const img = new Image();
    img.src = preview;
    img.onload = () => {
      const w = Math.round((img.naturalWidth * pct) / 100);
      const h = Math.round((img.naturalHeight * pct) / 100);
      setWidth(w);
      setHeight(h);
    };
  };

  const downloadResized = () => {
    if (!preview || !file || width <= 0 || height <= 0) return;
    const img = new Image();
    img.src = preview;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(blob => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `resized_${width}x${height}_${file.name}`;
            a.click();
            URL.revokeObjectURL(url);
          }
        }, file.type || 'image/png');
      }
    };
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
          <input type="file" id="resize-upload" accept="image/*" onChange={handleSelect} className="hidden" />
          <label htmlFor="resize-upload" className="cursor-pointer block">
            <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
              Choose an image to resize
            </span>
          </label>
        </div>
      ) : (
        <div className="p-4 sm:p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-6">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-4">
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:items-center gap-3 min-w-0">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-n1-text-muted mb-1">
                  Width (px)
                </label>
                <input
                  type="number"
                  value={width}
                  onChange={e => handleWidthChange(Number(e.target.value))}
                  className="w-full sm:w-28 min-w-0 p-2 min-h-[44px] rounded-lg bg-n1-surface-raised border border-n1-border text-sm sm:text-xs font-mono text-n1-text-primary focus-ring"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-n1-text-muted mb-1">
                  Height (px)
                </label>
                <input
                  type="number"
                  value={height}
                  onChange={e => handleHeightChange(Number(e.target.value))}
                  className="w-full sm:w-28 min-w-0 p-2 min-h-[44px] rounded-lg bg-n1-surface-raised border border-n1-border text-sm sm:text-xs font-mono text-n1-text-primary focus-ring"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-n1-text-secondary col-span-full sm:mt-4 cursor-pointer select-none min-h-[36px]">
                <input
                  type="checkbox"
                  checked={lockAspect}
                  onChange={e => setLockAspect(e.target.checked)}
                  className="rounded border-n1-border text-n1-accent focus:ring-n1-accent"
                />
                <span>Lock Aspect Ratio</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[25, 50, 75, 100].map(p => (
                <button
                  key={p}
                  onClick={() => setScale(p)}
                  className="px-2.5 py-1 text-xs font-mono rounded bg-n1-surface-raised border border-n1-border-subtle hover:bg-n1-accent-soft hover:text-n1-accent-text"
                >
                  {p}%
                </button>
              ))}
            </div>

            <Button variant="primary" size="sm" onClick={downloadResized}>
              Download Resized
            </Button>
          </div>

          <div className="flex justify-center p-4 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle">
            <img src={preview} alt="Preview" className="max-h-72 object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}

// ── 4. JPG to PNG Converter ─────────────────────────────────────────────────
export function JpgToPngTool() {
  const [file, setFile] = useWorkspaceScopedState<File | null>('jpgpng_file', null);
  const [pngBlob, setPngBlob] = useWorkspaceScopedState<Blob | null>('jpgpng_blob', null);
  const [pngUrl, setPngUrl] = useState<string>('');

  useEffect(() => {
    if (!pngBlob) {
      setPngUrl('');
      return;
    }
    const url = URL.createObjectURL(pngBlob);
    setPngUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pngBlob]);

  const convertJpgToPng = useCallback(
    (f: File) => {
      setFile(f);
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          canvas.toBlob(blob => {
            canvas.width = 0;
            canvas.height = 0;
            URL.revokeObjectURL(url);
            if (blob) {
              setPngBlob(blob);
            }
          }, 'image/png');
        } else {
          canvas.width = 0;
          canvas.height = 0;
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    },
    [setFile, setPngBlob]
  );

  useIncomingToolHandoff('jpg-to-png', handoff => {
    const f = handoff.files[0];
    if (f) convertJpgToPng(f);
  });

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) convertJpgToPng(f);
  };

  const download = () => {
    if (!pngUrl || !file) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `${file.name.replace(/\.[^.]+$/, '')}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
        <input type="file" id="jpgpng-upload" accept="image/jpeg" onChange={handleSelect} className="hidden" />
        <label htmlFor="jpgpng-upload" className="cursor-pointer block">
          <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
            Select a JPG image to convert to PNG
          </span>
          <span className="text-xs text-[var(--color-text-muted)] mt-1 block">
            Lossless client-side conversion via browser Canvas
          </span>
        </label>
      </div>

      {pngUrl && (
        <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] flex flex-col items-center gap-4">
          <img src={pngUrl} alt="PNG output" className="max-h-64 object-contain rounded-lg" />
          <Button variant="primary" size="sm" onClick={download}>
            Download PNG File
          </Button>
        </div>
      )}
    </div>
  );
}

// ── 6. WebP Converter ───────────────────────────────────────────────────────
export function WebpConverterTool() {
  const [file, setFile] = useWorkspaceScopedState<File | null>('webp_file', null);
  const [targetFormat, setTargetFormat] = useWorkspaceScopedState<'image/webp' | 'image/png' | 'image/jpeg'>(
    'webp_target',
    'image/webp'
  );
  const [quality, setQuality] = useWorkspaceScopedState<number>('webp_quality', 0.85);
  const [outputBlob, setOutputBlob] = useWorkspaceScopedState<Blob | null>('webp_blob', null);
  const [outputUrl, setOutputUrl] = useState('');

  useEffect(() => {
    if (!outputBlob) {
      setOutputUrl('');
      return;
    }
    const url = URL.createObjectURL(outputBlob);
    setOutputUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [outputBlob]);

  const convert = useCallback(
    (f: File, format: string, q: number) => {
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          canvas.toBlob(
            blob => {
              canvas.width = 0;
              canvas.height = 0;
              URL.revokeObjectURL(url);
              if (blob) {
                setOutputBlob(blob);
              }
            },
            format,
            q
          );
        } else {
          canvas.width = 0;
          canvas.height = 0;
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    },
    [setOutputBlob]
  );

  useIncomingToolHandoff('webp-converter', handoff => {
    const f = handoff.files[0];
    if (f) {
      setFile(f);
    }
  });

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
    }
  };

  useEffect(() => {
    if (file) {
      convert(file, targetFormat, quality);
    }
  }, [file, targetFormat, quality, convert]);

  const download = () => {
    if (!outputUrl || !file) return;
    const ext = targetFormat === 'image/webp' ? 'webp' : targetFormat === 'image/png' ? 'png' : 'jpg';
    const a = document.createElement('a');
    a.href = outputUrl;
    a.download = `converted_${file.name.replace(/\.[^.]+$/, '')}.${ext}`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
        <input type="file" id="webp-upload" accept="image/*" onChange={handleSelect} className="hidden" />
        <label htmlFor="webp-upload" className="cursor-pointer block">
          <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
            Choose an image to convert
          </span>
          <span className="text-xs text-[var(--color-text-muted)] mt-1 block">
            Convert PNG/JPG to WebP or WebP to PNG/JPG in browser
          </span>
        </label>
      </div>

      {file && (
        <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-[var(--color-text-secondary)]">Target Format:</span>
              <button
                onClick={() => setTargetFormat('image/webp')}
                className={`px-3 py-1 text-xs rounded-lg border font-mono ${
                  targetFormat === 'image/webp'
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-bold'
                    : 'border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                WebP
              </button>
              <button
                onClick={() => setTargetFormat('image/png')}
                className={`px-3 py-1 text-xs rounded-lg border font-mono ${
                  targetFormat === 'image/png'
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-bold'
                    : 'border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                PNG
              </button>
              <button
                onClick={() => setTargetFormat('image/jpeg')}
                className={`px-3 py-1 text-xs rounded-lg border font-mono ${
                  targetFormat === 'image/jpeg'
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text font-bold'
                    : 'border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                JPG
              </button>
            </div>

            {targetFormat !== 'image/png' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-n1-text-secondary">Quality:</span>
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={quality}
                  onChange={e => setQuality(parseFloat(e.target.value))}
                  className="w-24 accent-n1-accent"
                />
                <span className="font-mono text-n1-accent-text">{Math.round(quality * 100)}%</span>
              </div>
            )}

            <Button variant="primary" size="sm" onClick={download}>
              Download Converted File
            </Button>
          </div>

          {outputUrl && (
            <div className="flex justify-center p-4 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle">
              <img src={outputUrl} alt="Converted" className="max-h-72 object-contain rounded-lg" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
