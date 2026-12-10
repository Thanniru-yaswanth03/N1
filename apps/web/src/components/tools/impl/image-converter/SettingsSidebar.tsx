'use client';

import React from 'react';
import {
  BrowserCapabilities,
  ConversionSettings,
  OutputImageFormat,
  ResizeFitMode,
  ResizeMode,
  RotationDegrees,
} from '../../../../lib/image-converter/types';
import {
  formatSupportsLossyQuality,
  formatSupportsMetadataEmbedding,
  formatSupportsTransparency,
} from '../../../../lib/image-converter/capabilities';

interface SettingsSidebarProps {
  settings: ConversionSettings;
  onChange: (next: ConversionSettings) => void;
  capabilities: BrowserCapabilities | null;
  concurrency: number;
  onConcurrencyChange: (n: number) => void;
  lowMemoryMode: boolean;
  onLowMemoryModeChange: (val: boolean) => void;
  preserveFolderStructure: boolean;
  onPreserveFolderStructureChange: (val: boolean) => void;
  deduplicateByContent: boolean;
  onDeduplicateByContentChange: (val: boolean) => void;
  zipSplitMb: number;
  onZipSplitMbChange: (mb: number) => void;
  disabled?: boolean;
}

const OUTPUT_FORMATS: Array<{
  id: OutputImageFormat;
  label: string;
  desc: string;
}> = [
  { id: 'jpg', label: 'JPG', desc: 'Universal lossy' },
  { id: 'jpeg', label: 'JPEG', desc: 'Standard .jpeg' },
  { id: 'png', label: 'PNG', desc: 'Lossless alpha' },
  { id: 'webp', label: 'WebP', desc: 'Compact web' },
  { id: 'avif', label: 'AVIF', desc: 'Next-gen HDR' },
  { id: 'bmp', label: 'BMP', desc: 'Uncompressed' },
];

const MATTE_SWATCHES = ['#FFFFFF', '#000000', '#0F172A', '#F3F4F6'];

export function SettingsSidebar({
  settings,
  onChange,
  capabilities,
  concurrency,
  onConcurrencyChange,
  lowMemoryMode,
  onLowMemoryModeChange,
  preserveFolderStructure,
  onPreserveFolderStructureChange,
  deduplicateByContent,
  onDeduplicateByContentChange,
  zipSplitMb,
  onZipSplitMbChange,
  disabled = false,
}: SettingsSidebarProps) {
  const update = <K extends keyof ConversionSettings>(
    key: K,
    value: ConversionSettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  const supportsLossy = formatSupportsLossyQuality(settings.outputFormat);
  const supportsAlpha = formatSupportsTransparency(settings.outputFormat);
  const metaSupport = formatSupportsMetadataEmbedding(settings.outputFormat);
  const maxHardware = Math.min(8, Math.max(2, capabilities?.hardwareConcurrency || 4));

  return (
    <aside
      aria-label="Conversion Settings"
      className="rounded-xl border border-n1-border bg-n1-surface flex flex-col divide-y divide-n1-border-subtle"
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between bg-n1-surface-raised/60 rounded-t-xl">
        <h2 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
          Output Pipeline Settings
        </h2>
        <span className="text-[11px] font-mono text-n1-text-muted">
          {settings.outputFormat.toUpperCase()}
          {supportsLossy ? ` · ${settings.quality}%` : ' · Lossless'}
        </span>
      </div>

      {/* 1. Target Output Format */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-n1-text-secondary">
            Output Format
          </label>
          <span className="text-[11px] text-n1-text-muted">
            {supportsLossy ? 'Lossy encoder' : 'Mathematically lossless'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {OUTPUT_FORMATS.map(fmt => {
            const supported = capabilities ? capabilities.encoders[fmt.id] : fmt.id !== 'avif';
            const active = settings.outputFormat === fmt.id;
            return (
              <button
                key={fmt.id}
                type="button"
                disabled={disabled || !supported}
                onClick={() => update('outputFormat', fmt.id)}
                title={
                  supported
                    ? `${fmt.label}: ${fmt.desc}`
                    : `${fmt.label} encoding is unsupported by this browser's Canvas encoder`
                }
                className={`px-2 py-2 rounded-lg border text-left transition-colors min-h-[44px] ${
                  active
                    ? 'border-n1-purple bg-n1-purple/15 text-n1-text-primary'
                    : supported
                    ? 'border-n1-border-subtle bg-n1-surface-raised/60 text-n1-text-secondary hover:border-n1-border hover:text-n1-text-primary'
                    : 'border-n1-border-subtle bg-n1-surface text-n1-text-muted opacity-45 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold font-mono">
                  <span>{fmt.label}</span>
                  {!supported && <span className="text-[9px] text-amber-400">N/A</span>}
                </div>
                <div className="text-[10px] text-n1-text-muted truncate">{fmt.desc}</div>
              </button>
            );
          })}
        </div>

        {capabilities && !capabilities.encoders.avif && (
          <p className="text-[11px] text-n1-text-muted leading-snug">
            AVIF output is disabled because this browser does not expose Canvas AVIF encoding (AVIF files can still be decoded as inputs).
          </p>
        )}

        {/* Quality Slider */}
        {supportsLossy ? (
          <div className="pt-1.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-n1-text-secondary">Encoder Quality</span>
              <span className="font-mono font-bold text-n1-purple-light">{settings.quality}%</span>
            </div>
            <input
              type="range"
              aria-label="Encoder Quality"
              min={10}
              max={100}
              step={1}
              disabled={disabled}
              value={settings.quality}
              onChange={e => update('quality', Number(e.target.value))}
              className="w-full accent-n1-purple cursor-pointer h-2"
            />
            <p className="text-[11px] text-n1-text-muted leading-snug">
              {settings.quality === 100
                ? '100% selects maximum encoder quality (still lossy compression, not mathematical bit-exact lossless; choose PNG or BMP for lossless pixels).'
                : 'Balances file size vs visual detail. Recommended: 82–92%.'}
            </p>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-n1-surface-raised border border-n1-border-subtle text-[11px] text-n1-text-secondary">
            {settings.outputFormat.toUpperCase()} writes mathematically lossless pixel channels. Lossy quality compression does not apply.
          </div>
        )}
      </div>

      {/* 2. Resize & Geometry */}
      <div className="p-4 space-y-3">
        <label className="block text-xs font-semibold text-n1-text-secondary">
          Resize &amp; Aspect Ratio
        </label>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-n1-surface-raised border border-n1-border-subtle">
          {(
            [
              { id: 'original', label: 'Original' },
              { id: 'custom', label: 'Dimensions' },
              { id: 'percentage', label: 'Scale %' },
            ] as Array<{ id: ResizeMode; label: string }>
          ).map(mode => (
            <button
              key={mode.id}
              type="button"
              disabled={disabled}
              onClick={() => update('resizeMode', mode.id)}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                settings.resizeMode === mode.id
                  ? 'bg-n1-purple text-white'
                  : 'text-n1-text-secondary hover:text-n1-text-primary'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {settings.resizeMode === 'custom' && (
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-n1-text-muted mb-1">Width (px)</label>
                <input
                  type="number"
                  min={1}
                  max={20000}
                  disabled={disabled}
                  value={settings.targetWidth}
                  onChange={e => update('targetWidth', Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-purple"
                />
              </div>
              <div>
                <label className="block text-[11px] text-n1-text-muted mb-1">Height (px)</label>
                <input
                  type="number"
                  min={1}
                  max={20000}
                  disabled={disabled}
                  value={settings.targetHeight}
                  onChange={e => update('targetHeight', Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-text-primary focus:outline-none focus:border-n1-purple"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.maintainAspectRatio}
                disabled={disabled}
                onChange={e => update('maintainAspectRatio', e.target.checked)}
                className="accent-n1-purple rounded"
              />
              <span>Maintain aspect ratio</span>
            </label>

            {settings.maintainAspectRatio && (
              <div>
                <label className="block text-[11px] text-n1-text-muted mb-1">Fit Behavior</label>
                <select
                  value={settings.fitMode}
                  disabled={disabled}
                  onChange={e => update('fitMode', e.target.value as ResizeFitMode)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary focus:outline-none focus:border-n1-purple"
                >
                  <option value="fit-within">Fit inside bounds (proportional resize)</option>
                  <option value="contain">Contain in exact box (letterbox/matte)</option>
                  <option value="cover">Cover exact box (center crop)</option>
                  <option value="stretch">Stretch to exact W × H</option>
                </select>
              </div>
            )}
          </div>
        )}

        {settings.resizeMode === 'percentage' && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-xs">
              <span className="text-n1-text-muted">Scale Factor</span>
              <span className="font-mono font-bold text-n1-purple-light">
                {settings.scalePercent}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={200}
              step={5}
              disabled={disabled}
              value={settings.scalePercent}
              onChange={e => update('scalePercent', Number(e.target.value))}
              className="w-full accent-n1-purple cursor-pointer"
            />
            <div className="flex gap-1.5">
              {[25, 50, 75, 100, 150].map(pct => (
                <button
                  key={pct}
                  type="button"
                  disabled={disabled}
                  onClick={() => update('scalePercent', pct)}
                  className={`flex-1 py-1 text-[11px] font-mono rounded border ${
                    settings.scalePercent === pct
                      ? 'border-n1-purple bg-n1-purple/15 text-n1-text-primary font-bold'
                      : 'border-n1-border-subtle text-n1-text-muted hover:text-n1-text-primary'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Rotation & Flip */}
        <div className="pt-1 space-y-2">
          <span className="block text-[11px] text-n1-text-muted">Rotation &amp; Mirror</span>
          <div className="flex flex-wrap gap-1.5">
            {([0, 90, 180, 270] as RotationDegrees[]).map(deg => (
              <button
                key={deg}
                type="button"
                disabled={disabled}
                onClick={() => update('rotation', deg)}
                className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                  settings.rotation === deg
                    ? 'border-n1-purple bg-n1-purple/15 text-n1-text-primary font-bold'
                    : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary hover:text-n1-text-primary'
                }`}
              >
                {deg}°
              </button>
            ))}
            <button
              type="button"
              disabled={disabled}
              onClick={() => update('flipHorizontal', !settings.flipHorizontal)}
              className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                settings.flipHorizontal
                  ? 'border-n1-purple bg-n1-purple/15 text-n1-text-primary font-semibold'
                  : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary'
              }`}
              title="Flip Horizontally"
            >
              Flip H
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => update('flipVertical', !settings.flipVertical)}
              className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                settings.flipVertical
                  ? 'border-n1-purple bg-n1-purple/15 text-n1-text-primary font-semibold'
                  : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary'
              }`}
              title="Flip Vertically"
            >
              Flip V
            </button>
          </div>
        </div>
      </div>

      {/* 3. Transparency & Background Matte */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-n1-text-secondary">
            Transparency &amp; Matte
          </label>
          <span className="text-[11px] font-mono text-n1-text-muted">
            {supportsAlpha ? 'Alpha capable' : 'Opaque target'}
          </span>
        </div>

        {supportsAlpha && (
          <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={disabled}
              checked={settings.preserveTransparency}
              onChange={e => update('preserveTransparency', e.target.checked)}
              className="accent-n1-purple rounded"
            />
            <span>Preserve transparent background</span>
          </label>
        )}

        {(!supportsAlpha || !settings.preserveTransparency) && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-raised">
            <div className="min-w-0">
              <div className="text-xs font-medium text-n1-text-primary">Background Color</div>
              <div className="text-[11px] font-mono text-n1-text-muted">
                {settings.backgroundColor}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {MATTE_SWATCHES.map(hex => (
                <button
                  key={hex}
                  type="button"
                  disabled={disabled}
                  onClick={() => update('backgroundColor', hex)}
                  className={`w-6 h-6 rounded border transition-transform ${
                    settings.backgroundColor.toUpperCase() === hex
                      ? 'ring-2 ring-n1-purple scale-105 border-white'
                      : 'border-n1-border'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={`Use ${hex} background`}
                />
              ))}
              <input
                type="color"
                aria-label="Custom matte background color"
                disabled={disabled}
                value={settings.backgroundColor}
                onChange={e => update('backgroundColor', e.target.value.toUpperCase())}
                className="w-7 h-7 rounded border border-n1-border cursor-pointer bg-transparent"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Naming & Directory Structure */}
      <div className="p-4 space-y-2.5">
        <label className="block text-xs font-semibold text-n1-text-secondary">
          Filenames &amp; Folders
        </label>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            placeholder="Prefix (e.g. web_)"
            disabled={disabled}
            value={settings.filenamePrefix}
            onChange={e => update('filenamePrefix', e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary placeholder:text-n1-text-muted focus:outline-none focus:border-n1-purple"
          />
          <input
            type="text"
            placeholder="Suffix (e.g. _v1)"
            disabled={disabled}
            value={settings.filenameSuffix}
            onChange={e => update('filenameSuffix', e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary placeholder:text-n1-text-muted focus:outline-none focus:border-n1-purple"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={disabled}
            checked={settings.preserveOriginalFilename}
            onChange={e => update('preserveOriginalFilename', e.target.checked)}
            className="accent-n1-purple rounded"
          />
          <span>Preserve original filenames</span>
        </label>

        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={disabled}
              checked={settings.sequentialNaming}
              onChange={e => update('sequentialNaming', e.target.checked)}
              className="accent-n1-purple rounded"
            />
            <span>Add sequential numbers</span>
          </label>
          {settings.sequentialNaming && (
            <input
              type="number"
              min={1}
              max={99999}
              aria-label="Sequential start index"
              disabled={disabled}
              value={settings.sequentialStart}
              onChange={e => update('sequentialStart', Math.max(1, Number(e.target.value) || 1))}
              className="w-20 px-2 py-1 rounded border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-text-primary"
            />
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={disabled}
            checked={preserveFolderStructure}
            onChange={e => onPreserveFolderStructureChange(e.target.checked)}
            className="accent-n1-purple rounded"
          />
          <span>Preserve folder structure on export</span>
        </label>
      </div>

      {/* 5. Metadata, AAE & Batch Engine */}
      <div className="p-4 space-y-3">
        <div>
          <label className="block text-xs font-semibold text-n1-text-secondary mb-1.5">
            EXIF &amp; Privacy Metadata
          </label>
          <select
            value={settings.metadataMode}
            disabled={disabled}
            onChange={e => update('metadataMode', e.target.value as ConversionSettings['metadataMode'])}
            className="w-full px-2.5 py-2 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary focus:outline-none focus:border-n1-purple"
          >
            <option value="preserve-no-gps">Preserve EXIF · Strip GPS &amp; location (Safe)</option>
            <option value="strip-all">Strip all EXIF metadata</option>
            <option value="preserve-all">Preserve all EXIF (normalize orientation)</option>
          </select>

          {settings.metadataMode !== 'strip-all' && !metaSupport.supported && (
            <p className="mt-1.5 p-2 rounded-lg bg-n1-warning-soft border border-n1-warning-border text-[11px] text-n1-warning-text leading-snug">
              {metaSupport.reason}
            </p>
          )}
        </div>

        <div className="pt-1 border-t border-n1-border-subtle space-y-2">
          <label className="flex items-start gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={disabled}
              checked={settings.applyExperimentalAaeAdjustments}
              onChange={e => update('applyExperimentalAaeAdjustments', e.target.checked)}
              className="accent-n1-purple rounded mt-0.5"
            />
            <span>
              <span className="font-medium text-n1-text-primary block">
                Experimental AAE Edit Renderer
              </span>
              <span className="text-[11px] text-n1-text-muted leading-tight block">
                Only applies explicit crop/straighten/basic monochrome filters if present. Proprietary Apple tonal curves cannot be cloned identically.
              </span>
            </span>
          </label>
        </div>

        {/* Engine Concurrency & Memory Profile */}
        <div className="pt-2 border-t border-n1-border-subtle space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-n1-text-secondary">Batch Engine</span>
            <span className="text-[11px] font-mono text-n1-text-muted">
              {lowMemoryMode ? 'Low-Memory Active' : `${concurrency} Worker${concurrency > 1 ? 's' : ''}`}
            </span>
          </div>

          <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={disabled}
              checked={lowMemoryMode}
              onChange={e => onLowMemoryModeChange(e.target.checked)}
              className="accent-n1-purple rounded"
            />
            <span>Low-Memory Mode (recommended for 100–1,000+ files)</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-n1-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={disabled}
              checked={deduplicateByContent}
              onChange={e => onDeduplicateByContentChange(e.target.checked)}
              className="accent-n1-purple rounded"
            />
            <span>Skip duplicate content (SHA-256)</span>
          </label>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label className="block text-[11px] text-n1-text-muted mb-1">
                Workers ({lowMemoryMode ? '1' : concurrency})
              </label>
              <input
                type="range"
                min={1}
                max={maxHardware}
                disabled={disabled || lowMemoryMode}
                value={lowMemoryMode ? 1 : concurrency}
                onChange={e => onConcurrencyChange(Number(e.target.value))}
                className="w-full accent-n1-purple cursor-pointer disabled:opacity-45"
              />
            </div>

            <div>
              <label className="block text-[11px] text-n1-text-muted mb-1">ZIP Split Size</label>
              <select
                value={zipSplitMb}
                disabled={disabled}
                onChange={e => onZipSplitMbChange(Number(e.target.value))}
                className="w-full px-2 py-1 rounded border border-n1-border bg-n1-surface-raised text-xs font-mono text-n1-text-primary"
              >
                <option value={150}>150 MB (Mobile safe)</option>
                <option value={350}>350 MB (Balanced)</option>
                <option value={700}>700 MB (Desktop)</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
