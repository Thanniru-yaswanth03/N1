'use client';

import React, { useState } from 'react';
import { extractExifSummary } from '../../../lib/image-converter/metadata';

export function ImageMetadataTool() {
  const [metadata, setMetadata] = useState<{
    name: string;
    size: string;
    type: string;
    width: number;
    height: number;
    aspectRatio: string;
    lastModified: string;
    exif: Record<string, string>;
  } | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    const url = URL.createObjectURL(file);
    let naturalWidth = 0;
    let naturalHeight = 0;
    try {
      await new Promise<void>(resolve => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = url;
      });
      naturalWidth = img.naturalWidth;
      naturalHeight = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }

    const exifTags: Record<string, string> = {};
    try {
      const summary = await extractExifSummary(file);
      if (summary) {
        if (summary.make) exifTags['Camera Make'] = summary.make;
        if (summary.model) exifTags['Camera Model'] = summary.model;
        if (summary.dateTimeOriginal) exifTags['Date Taken'] = summary.dateTimeOriginal;
        if (summary.exposureTime) exifTags['Exposure'] = summary.exposureTime;
        if (summary.fNumber) exifTags['Aperture'] = `f/${summary.fNumber}`;
        if (summary.iso) exifTags['ISO'] = String(summary.iso);
        if (summary.orientation) exifTags['Orientation'] = String(summary.orientation);
        exifTags['GPS Metadata'] = summary.hasGps ? 'Present (sensitive location coords)' : 'None detected';
      }
    } catch {
      // EXIF parsing failure is non-fatal
    }

    setMetadata({
      name: file.name,
      size: `${(file.size / 1024).toFixed(1)} KB (${file.size.toLocaleString()} bytes)`,
      type: file.type || 'Unknown',
      width: naturalWidth,
      height: naturalHeight,
      aspectRatio: naturalHeight > 0 ? `${(naturalWidth / naturalHeight).toFixed(2)} : 1` : 'Unknown',
      lastModified: new Date(file.lastModified).toUTCString(),
      exif: exifTags,
    });
  };

  return (
    <div className="space-y-6">
      <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-center">
        <input type="file" id="meta-upload" accept="image/*" onChange={handleFile} className="hidden" />
        <label htmlFor="meta-upload" className="cursor-pointer block">
          <span className="text-sm font-semibold text-[var(--color-text-primary)] block">
            Upload an image to inspect technical metadata
          </span>
          <span className="text-xs text-[var(--color-text-muted)] mt-1 block">
            Inspect dimensions, MIME type, aspect ratio, byte size, and EXIF flags
          </span>
        </label>
      </div>

      {metadata && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] overflow-hidden">
          <div className="px-5 py-3 bg-n1-surface-raised border-b border-n1-border-subtle text-xs font-semibold text-n1-accent-text">
            TECHNICAL IMAGE METRICS
          </div>
          <div className="p-5 font-mono text-xs divide-y divide-[var(--color-border-subtle)]/40">
            {[
              ['File Name', metadata.name],
              ['MIME Type', metadata.type],
              ['File Size', metadata.size],
              ['Resolution', `${metadata.width} × ${metadata.height} pixels`],
              ['Aspect Ratio', metadata.aspectRatio],
              ['Last Modified', metadata.lastModified],
              ...Object.entries(metadata.exif),
            ].map(([k, v]) => (
              <div key={k} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--color-text-muted)]">{k}</span>
                <span className="text-[var(--color-text-primary)] font-medium break-all">{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
