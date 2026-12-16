'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { createDefaultAdjustmentsConfig, createDefaultCropConfig } from '../../lib/image-studio/edit-recipe';
import {
  buildSafeMetadataExportReport,
  inspectDeepImageMetadata,
  type DeepImageMetadataAudit,
} from '../../lib/image-studio/metadata';
import { computeCollageCellRects } from '../../lib/image-studio/collage';
import { SIMILARITY_DISCLAIMER } from '../../lib/image-studio/duplicate-detection';
import type {
  CropAspectPreset,
  ImageAsset,
  StudioOutputFormat,
} from '../../lib/image-studio/types';
import type { N1ImageStudioController, StudioSessionSnapshot } from '../../lib/image-studio/studio-store';

interface StudioInspectorsProps {
  controller: N1ImageStudioController;
  snapshot: StudioSessionSnapshot;
  activeAsset: ImageAsset | null;
  sampledColor: { hex: string; rgb: string; hsl: string; a: number } | null;
  onAddColorToClipboard: (label: string, text: string) => void;
  onAddMetadataToClipboard: (filename: string, jsonText: string) => void;
  onExportZip: () => void;
  onSaveToFolder: () => void;
  onInspectOutputInLens: (asset: ImageAsset) => void;
}

const ASPECT_PRESETS: Array<{ id: CropAspectPreset; label: string; ratio: number | null }> = [
  { id: 'free', label: 'Free', ratio: null },
  { id: 'original', label: 'Orig', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
];

const RESIZE_PRESETS = [
  { label: '1920 × 1080', w: 1920, h: 1080 },
  { label: '1080 × 1080', w: 1080, h: 1080 },
  { label: '1080 × 1350', w: 1080, h: 1350 },
  { label: '1080 × 1920', w: 1080, h: 1920 },
  { label: '1280 × 720', w: 1280, h: 720 },
];

export function StudioInspectors({
  controller,
  snapshot,
  activeAsset,
  sampledColor,
  onAddColorToClipboard,
  onAddMetadataToClipboard,
  onExportZip,
  onSaveToFolder,
  onInspectOutputInLens,
}: StudioInspectorsProps) {
  const { mode, recipe, capabilities, exportConfig, batchConfig, collageConfig } = snapshot;
  const [deepMeta, setDeepMeta] = useState<DeepImageMetadataAudit | null>(null);
  const [exportSensitiveMeta, setExportSensitiveMeta] = useState(false);

  useEffect(() => {
    let active = true;
    const raw = activeAsset ? controller.getRawFile(activeAsset.id) : null;
    if (!raw || activeAsset?.detectedFormat === 'aae') {
      setDeepMeta(null);
      return;
    }
    inspectDeepImageMetadata(raw)
      .then(res => {
        if (active) setDeepMeta(res);
      })
      .catch(() => {
        if (active) setDeepMeta(null);
      });
    return () => {
      active = false;
    };
  }, [activeAsset, controller]);

  const activeEncoder = capabilities?.encoders[recipe.compression.format];
  const isLossless = activeEncoder ? !activeEncoder.supportsLossyQuality : false;

  const setModeHeader = (title: string, subtitle: string) => (
    <div className="pb-3 border-b border-n1-border-subtle">
      <h2 className="text-sm font-bold text-n1-text-primary">{title}</h2>
      <p className="text-[11px] text-n1-text-muted mt-0.5 leading-relaxed">{subtitle}</p>
    </div>
  );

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

  return (
    <div className="space-y-4 text-xs">
      {/* 1. CONVERT */}
      {mode === 'convert' && (
        <>
          {setModeHeader(
            'Format Conversion & Codecs',
            'Real browser-native & MIT/WASM decoders. Unsupported browser encoders are automatically disabled.'
          )}
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Target output format">
            {(['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp', 'ico'] as StudioOutputFormat[]).map(fmt => {
              const enc = capabilities?.encoders[fmt];
              const supported = enc ? enc.supported : fmt !== 'avif';
              const active = recipe.compression.format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  disabled={!supported}
                  onClick={() =>
                    controller.updateRecipe(r => ({
                      ...r,
                      compression: {
                        ...r.compression,
                        format: fmt,
                        losslessPngOrBmp: fmt === 'png' || fmt === 'bmp' || fmt === 'ico',
                      },
                    }))
                  }
                  className={`min-h-[42px] px-2 py-1.5 rounded-lg border text-left transition-colors focus-ring cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                      : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary'
                  }`}
                >
                  <div className="font-mono text-xs uppercase">{fmt}</div>
                  <div className="text-[10px] text-n1-text-muted">
                    {!supported ? 'N/A' : fmt === 'png' || fmt === 'bmp' ? 'Lossless' : fmt === 'ico' ? '≤256px' : 'Lossy'}
                  </div>
                </button>
              );
            })}
          </div>

          {(recipe.compression.format === 'jpg' || recipe.compression.format === 'jpeg') && (
            <div className="space-y-1.5 p-3 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle">
              <label htmlFor="studio-matte-color" className="block font-semibold text-n1-text-secondary">
                Transparency Matte Background
              </label>
              <div className="flex items-center gap-2">
                {['#FFFFFF', '#000000', '#0F172A', '#F3F4F6'].map(hex => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set matte ${hex}`}
                    onClick={() =>
                      controller.updateRecipe(r => ({
                        ...r,
                        compression: { ...r.compression, matteBackground: hex },
                      }))
                    }
                    className={`w-7 h-7 rounded-md border cursor-pointer ${
                      recipe.compression.matteBackground.toUpperCase() === hex
                        ? 'border-n1-accent ring-2 ring-n1-accent/40'
                        : 'border-n1-border'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  id="studio-matte-color"
                  type="color"
                  value={recipe.compression.matteBackground}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      compression: { ...r.compression, matteBackground: e.target.value },
                    }))
                  }
                  className="w-8 h-7 rounded border border-n1-border bg-transparent cursor-pointer"
                />
              </div>
            </div>
          )}

          {capabilities && (
            <div className="p-3 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle space-y-1.5">
              <div className="font-semibold text-n1-text-primary">Runtime Codec Matrix</div>
              <div className="text-[11px] text-n1-text-muted space-y-1 font-mono">
                <div>HEIC Decode: {capabilities.decoders.heic.mechanism}</div>
                <div>AVIF Encode: {capabilities.encoders.avif.supported ? 'Verified' : 'Fallback Blocked'}</div>
                <div>Animated Inputs: Decodes Frame 1 (static output)</div>
                <div>Pipeline Color: 8-bit sRGB Canvas raster</div>
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 p-2.5 rounded-xl border border-n1-border-subtle bg-n1-surface-raised cursor-pointer">
            <input
              type="checkbox"
              checked={batchConfig.applyExperimentalAae}
              onChange={e => controller.setBatchConfig({ applyExperimentalAae: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              <strong className="text-n1-text-primary">Experimental Apple .AAE Adjustments</strong>
              <span className="block text-[11px] text-n1-text-muted">
                Applies basic monochrome/crop hints where readable; proprietary Core Image HDR/Portrait recipes cannot be replicated identically.
              </span>
            </span>
          </label>
        </>
      )}

      {/* 2. RESIZE */}
      {mode === 'resize' && (
        <>
          {setModeHeader(
            'Resize & Resampling',
            'Resize using exact dimensions, percentages, or long/short edge bounds without altering original files.'
          )}
          <div className="space-y-2">
            <label htmlFor="resize-mode-select" className="block font-semibold text-n1-text-secondary">
              Resize Strategy
            </label>
            <select
              id="resize-mode-select"
              value={recipe.resize.enabled ? recipe.resize.mode : 'original'}
              onChange={e => {
                const v = e.target.value as typeof recipe.resize.mode;
                controller.updateRecipe(r => ({
                  ...r,
                  resize: { ...r.resize, enabled: v !== 'original', mode: v },
                }));
              }}
              className="w-full min-h-[40px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary"
            >
              <option value="original">Original Dimensions</option>
              <option value="dimensions">Width × Height</option>
              <option value="percentage">Percentage Scale (%)</option>
              <option value="long-edge">Long-Edge Cap (px)</option>
              <option value="short-edge">Short-Edge Cap (px)</option>
              <option value="fit-bounds">Fit Within Box (W × H)</option>
            </select>
          </div>

          {recipe.resize.enabled && recipe.resize.mode !== 'original' && (
            <div className="space-y-3">
              {recipe.resize.mode === 'percentage' ? (
                <div>
                  <label htmlFor="resize-pct-input" className="block text-n1-text-secondary mb-1">
                    Scale Percentage ({recipe.resize.percentage ?? 100}%)
                  </label>
                  <input
                    id="resize-pct-input"
                    type="range"
                    min={10}
                    max={200}
                    value={recipe.resize.percentage ?? 100}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        resize: { ...r.resize, percentage: Number(e.target.value) },
                      }))
                    }
                    className="w-full"
                  />
                </div>
              ) : recipe.resize.mode === 'long-edge' || recipe.resize.mode === 'short-edge' ? (
                <div>
                  <label htmlFor="resize-edge-px" className="block text-n1-text-secondary mb-1">
                    {recipe.resize.mode === 'long-edge' ? 'Maximum Long Edge (px)' : 'Target Short Edge (px)'}
                  </label>
                  <input
                    id="resize-edge-px"
                    type="number"
                    min={16}
                    max={16384}
                    value={recipe.resize.maxEdge ?? 1920}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        resize: { ...r.resize, maxEdge: Math.max(16, Number(e.target.value) || 1920) },
                      }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary font-mono"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="resize-width-px" className="block text-n1-text-secondary mb-1">Width (px)</label>
                    <input
                      id="resize-width-px"
                      type="number"
                      min={1}
                      max={16384}
                      value={recipe.resize.width ?? 1920}
                      onChange={e =>
                        controller.updateRecipe(r => ({
                          ...r,
                          resize: { ...r.resize, width: Math.max(1, Number(e.target.value) || 1) },
                        }))
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="resize-height-px" className="block text-n1-text-secondary mb-1">Height (px)</label>
                    <input
                      id="resize-height-px"
                      type="number"
                      min={1}
                      max={16384}
                      value={recipe.resize.height ?? 1080}
                      onChange={e =>
                        controller.updateRecipe(r => ({
                          ...r,
                          resize: { ...r.resize, height: Math.max(1, Number(e.target.value) || 1) },
                        }))
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-n1-text-muted">Common Dimension Presets</span>
                <div className="flex flex-wrap gap-1.5">
                  {RESIZE_PRESETS.map(p => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        controller.updateRecipe(r => ({
                          ...r,
                          resize: {
                            ...r.resize,
                            enabled: true,
                            mode: 'dimensions',
                            width: p.w,
                            height: p.h,
                          },
                        }))
                      }
                      className="px-2 py-1 rounded border border-n1-border-subtle bg-n1-surface-raised hover:border-n1-accent-border font-mono text-[11px] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recipe.resize.maintainAspectRatio}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        resize: { ...r.resize, maintainAspectRatio: e.target.checked },
                      }))
                    }
                  />
                  <span>Lock Aspect Ratio</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recipe.resize.preventUpscaling}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        resize: { ...r.resize, preventUpscaling: e.target.checked },
                      }))
                    }
                  />
                  <span>Prevent Upscaling Small Images</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recipe.resize.padToExactDimensions}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        resize: { ...r.resize, padToExactDimensions: e.target.checked },
                      }))
                    }
                  />
                  <span>Letterbox / Pad to Exact Frame</span>
                </label>
              </div>

              <div>
                <label htmlFor="resize-resample" className="block text-n1-text-secondary mb-1">
                  Resampling Filter
                </label>
                <select
                  id="resize-resample"
                  value={recipe.resize.resampling}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      resize: { ...r.resize, resampling: e.target.value as 'high' | 'medium' | 'pixelated' },
                    }))
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-n1-text-primary"
                >
                  <option value="high">Smooth High Quality (Photo)</option>
                  <option value="medium">Balanced</option>
                  <option value="pixelated">Nearest Neighbor (Pixel Art)</option>
                </select>
              </div>
            </div>
          )}
        </>
      )}

      {/* 3. CROP & GEOMETRY */}
      {mode === 'crop' && (
        <>
          {setModeHeader(
            'Crop, Rotate & Straighten',
            'Keyboard-accessible fractional crop bounds plus orthogonal and free-angle straightening.'
          )}
          <div className="flex flex-wrap gap-1.5">
            {ASPECT_PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  controller.updateRecipe(r => {
                    if (p.id === 'free' || p.id === 'original') {
                      return { ...r, crop: { ...r.crop, aspectPreset: p.id, enabled: p.id !== 'free' || r.crop.enabled } };
                    }
                    const srcW = activeAsset?.dimensions?.width || 1000;
                    const srcH = activeAsset?.dimensions?.height || 1000;
                    const srcRatio = srcW / srcH;
                    let w = 0.85;
                    let h = (w * srcRatio) / (p.ratio || 1);
                    if (h > 0.9) {
                      h = 0.9;
                      w = (h * (p.ratio || 1)) / srcRatio;
                    }
                    return {
                      ...r,
                      crop: {
                        ...r.crop,
                        enabled: true,
                        aspectPreset: p.id,
                        x: Math.max(0, Number(((1 - w) / 2).toFixed(3))),
                        y: Math.max(0, Number(((1 - h) / 2).toFixed(3))),
                        width: Math.min(1, Number(w.toFixed(3))),
                        height: Math.min(1, Number(h.toFixed(3))),
                      },
                    };
                  });
                }}
                className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-mono cursor-pointer ${
                  recipe.crop.aspectPreset === p.id
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                    : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { key: 'x', label: 'Left X (%)', val: Math.round(recipe.crop.x * 100), max: 90 },
                { key: 'y', label: 'Top Y (%)', val: Math.round(recipe.crop.y * 100), max: 90 },
                { key: 'width', label: 'Width (%)', val: Math.round(recipe.crop.width * 100), max: 100 },
                { key: 'height', label: 'Height (%)', val: Math.round(recipe.crop.height * 100), max: 100 },
              ] as const
            ).map(fld => (
              <div key={fld.key}>
                <label htmlFor={`crop-${fld.key}`} className="block text-[11px] text-n1-text-secondary mb-1">
                  {fld.label}
                </label>
                <input
                  id={`crop-${fld.key}`}
                  type="number"
                  min={fld.key === 'width' || fld.key === 'height' ? 5 : 0}
                  max={fld.max}
                  value={fld.val}
                  onChange={e => {
                    const num = Math.max(fld.key === 'width' || fld.key === 'height' ? 5 : 0, Math.min(fld.max, Number(e.target.value) || 0)) / 100;
                    controller.updateRecipe(r => ({
                      ...r,
                      crop: {
                        ...r.crop,
                        enabled: true,
                        [fld.key]: Number(num.toFixed(3)),
                      },
                    }));
                  }}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised font-mono text-n1-text-primary"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {([0, 90, 180, 270] as const).map(deg => (
              <button
                key={deg}
                type="button"
                onClick={() =>
                  controller.updateRecipe(r => ({ ...r, crop: { ...r.crop, rotateDeg: deg } }))
                }
                className={`min-h-[38px] rounded-lg border font-mono cursor-pointer ${
                  recipe.crop.rotateDeg === deg
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                    : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                {deg}°
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                controller.updateRecipe(r => ({
                  ...r,
                  crop: { ...r.crop, flipHorizontal: !r.crop.flipHorizontal },
                }))
              }
              className={`min-h-[38px] rounded-lg border font-mono cursor-pointer ${
                recipe.crop.flipHorizontal
                  ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                  : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
              }`}
            >
              Flip H
            </button>
            <button
              type="button"
              onClick={() =>
                controller.updateRecipe(r => ({
                  ...r,
                  crop: { ...r.crop, flipVertical: !r.crop.flipVertical },
                }))
              }
              className={`min-h-[38px] rounded-lg border font-mono cursor-pointer ${
                recipe.crop.flipVertical
                  ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                  : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
              }`}
            >
              Flip V
            </button>
          </div>

          <div>
            <label htmlFor="crop-straighten" className="block text-n1-text-secondary mb-1">
              Straighten Angle ({recipe.crop.straightenDeg}°)
            </label>
            <input
              id="crop-straighten"
              type="range"
              min={-45}
              max={45}
              step={1}
              value={recipe.crop.straightenDeg}
              onChange={e =>
                controller.updateRecipe(r => ({
                  ...r,
                  crop: { ...r.crop, straightenDeg: Number(e.target.value) },
                }))
              }
              className="w-full"
            />
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => controller.updateRecipe(r => ({ ...r, crop: createDefaultCropConfig() }))}
          >
            Reset Crop & Transform
          </Button>
        </>
      )}

      {/* 4. ADJUSTMENTS */}
      {mode === 'adjust' && (
        <>
          {setModeHeader(
            'Mathematical Pixel Adjustments',
            'Real deterministic exposure, tone curves, temperature, sharpen & blur filters applied non-destructively.'
          )}
          <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
            {(
              [
                { k: 'exposure', label: 'Exposure', min: -100, max: 100, step: 1 },
                { k: 'brightness', label: 'Brightness', min: -100, max: 100, step: 1 },
                { k: 'contrast', label: 'Contrast', min: -100, max: 100, step: 1 },
                { k: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1 },
                { k: 'vibrance', label: 'Vibrance', min: -100, max: 100, step: 1 },
                { k: 'warmth', label: 'Temperature (Warmth)', min: -100, max: 100, step: 1 },
                { k: 'highlights', label: 'Highlights', min: -100, max: 100, step: 1 },
                { k: 'shadows', label: 'Shadows', min: -100, max: 100, step: 1 },
                { k: 'gamma', label: 'Gamma', min: 0.4, max: 2.2, step: 0.05 },
                { k: 'sharpen', label: 'Sharpen', min: 0, max: 100, step: 2 },
                { k: 'blur', label: 'Gaussian/Box Blur', min: 0, max: 12, step: 1 },
              ] as const
            ).map(sl => (
              <div key={sl.k}>
                <div className="flex justify-between text-[11px] mb-0.5">
                  <label htmlFor={`adj-${sl.k}`} className="text-n1-text-secondary">
                    {sl.label}
                  </label>
                  <span className="font-mono text-n1-text-primary">{recipe.adjustments[sl.k]}</span>
                </div>
                <input
                  id={`adj-${sl.k}`}
                  type="range"
                  min={sl.min}
                  max={sl.max}
                  step={sl.step}
                  value={recipe.adjustments[sl.k]}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      adjustments: {
                        ...r.adjustments,
                        enabled: true,
                        [sl.k]: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {(
              [
                { k: 'grayscale', label: 'Grayscale' },
                { k: 'sepia', label: 'Sepia' },
                { k: 'invert', label: 'Invert' },
              ] as const
            ).map(flag => (
              <button
                key={flag.k}
                type="button"
                onClick={() =>
                  controller.updateRecipe(r => ({
                    ...r,
                    adjustments: {
                      ...r.adjustments,
                      enabled: true,
                      [flag.k]: !r.adjustments[flag.k],
                    },
                  }))
                }
                className={`min-h-[36px] px-2.5 rounded-lg border cursor-pointer ${
                  recipe.adjustments[flag.k]
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                    : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                {flag.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => controller.applyCurrentRecipeToSelectedAssets()}
            >
              Copy Recipe to Selected Batch
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                controller.updateRecipe(r => ({ ...r, adjustments: createDefaultAdjustmentsConfig() }))
              }
            >
              Reset Adjustments
            </Button>
          </div>
        </>
      )}

      {/* 5. COMPRESSION STUDIO */}
      {mode === 'compress' && (
        <>
          {setModeHeader(
            'Compression Studio',
            'Bounded quality search & genuine byte savings verification across verified browser encoders.'
          )}
          {isLossless ? (
            <div className="p-3 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-secondary">
              {recipe.compression.format.toUpperCase()} uses lossless encoding — quality sliders do not change lossless outputs. Switch format to JPG, WebP, or AVIF for lossy byte compression.
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="comp-quality" className="font-semibold text-n1-text-secondary">
                    Encoder Quality
                  </label>
                  <span className="font-mono text-n1-accent-text">{recipe.compression.quality}%</span>
                </div>
                <input
                  id="comp-quality"
                  type="range"
                  min={5}
                  max={100}
                  value={recipe.compression.quality}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      compression: { ...r.compression, quality: Number(e.target.value) },
                    }))
                  }
                  className="w-full"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recipe.compression.targetSizeEnabled}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      compression: { ...r.compression, targetSizeEnabled: e.target.checked },
                    }))
                  }
                />
                <span className="font-semibold text-n1-text-primary">Target Approximate File Size (KB)</span>
              </label>

              {recipe.compression.targetSizeEnabled && (
                <div className="space-y-2 p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed">
                  <label htmlFor="comp-target-kb" className="block text-n1-text-secondary">
                    Max Target Budget (KB)
                  </label>
                  <input
                    id="comp-target-kb"
                    type="number"
                    min={10}
                    max={25000}
                    value={recipe.compression.targetSizeKb ?? 250}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        compression: {
                          ...r.compression,
                          targetSizeKb: Math.max(10, Number(e.target.value) || 250),
                        },
                      }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface font-mono"
                  />
                  <label className="flex items-start gap-2 text-[11px] text-n1-text-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recipe.compression.allowResizeFallbackForTarget}
                      onChange={e =>
                        controller.updateRecipe(r => ({
                          ...r,
                          compression: {
                            ...r.compression,
                            allowResizeFallbackForTarget: e.target.checked,
                          },
                        }))
                      }
                      className="mt-0.5"
                    />
                    <span>Allow authorized downscale fallback if minimum quality exceeds KB target</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {activeAsset?.output && (
            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-1 font-mono text-[11px]">
              <div>Requested Target: {activeAsset.output.targetSizeRequestedKb ? `${activeAsset.output.targetSizeRequestedKb} KB` : 'Quality-based'}</div>
              <div>Actual Output: {(activeAsset.output.outputBytes / 1024).toFixed(1)} KB (Q={activeAsset.output.qualityUsed}%)</div>
              <div>Dimensions: {activeAsset.output.outputDimensions.width}×{activeAsset.output.outputDimensions.height}</div>
              <div>Result: {activeAsset.output.targetAchieved === false ? 'Target Missed (reported honestly)' : `${activeAsset.output.percentSaved >= 0 ? `Saved ${activeAsset.output.percentSaved}%` : `Expanded +${Math.abs(activeAsset.output.percentSaved)}%`}`}</div>
            </div>
          )}
        </>
      )}

      {/* 6. WATERMARKING */}
      {mode === 'watermark' && (
        <>
          {setModeHeader(
            'Text & Image Watermarking',
            'Normalized cross-resolution placement burned locally into exported pixels without external fonts.'
          )}
          <label className="flex items-center gap-2 font-semibold text-n1-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={recipe.watermark.enabled}
              onChange={e =>
                controller.updateRecipe(r => ({
                  ...r,
                  watermark: { ...r.watermark, enabled: e.target.checked },
                }))
              }
            />
            <span>Enable Watermark Layer</span>
          </label>

          {recipe.watermark.enabled && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(['text', 'image'] as const).map(k => (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      controller.updateRecipe(r => ({
                        ...r,
                        watermark: { ...r.watermark, kind: k },
                      }))
                    }
                    className={`min-h-[36px] rounded-lg border font-semibold capitalize cursor-pointer ${
                      recipe.watermark.kind === k
                        ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text'
                        : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
                    }`}
                  >
                    {k} Stamp
                  </button>
                ))}
              </div>

              {recipe.watermark.kind === 'text' ? (
                <div className="space-y-2">
                  <label htmlFor="wm-text" className="block text-n1-text-secondary">Watermark Text</label>
                  <input
                    id="wm-text"
                    type="text"
                    value={recipe.watermark.text}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        watermark: { ...r.watermark, text: e.target.value },
                      }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="wm-color" className="block text-[11px] text-n1-text-secondary mb-1">Color</label>
                      <input
                        id="wm-color"
                        type="color"
                        value={recipe.watermark.color}
                        onChange={e =>
                          controller.updateRecipe(r => ({
                            ...r,
                            watermark: { ...r.watermark, color: e.target.value },
                          }))
                        }
                        className="w-full h-9 rounded border border-n1-border bg-transparent"
                      />
                    </div>
                    <div>
                      <label htmlFor="wm-font" className="block text-[11px] text-n1-text-secondary mb-1">System Font</label>
                      <select
                        id="wm-font"
                        value={recipe.watermark.fontFamily}
                        onChange={e =>
                          controller.updateRecipe(r => ({
                            ...r,
                            watermark: {
                              ...r.watermark,
                              fontFamily: e.target.value as 'sans-serif' | 'serif' | 'monospace',
                            },
                          }))
                        }
                        className="w-full min-h-[38px] px-2 rounded border border-n1-border bg-n1-surface-raised"
                      >
                        <option value="sans-serif">Sans-Serif</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Monospace</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2">
                  <label htmlFor="wm-image-upload" className="block font-semibold text-n1-text-secondary">
                    Import Watermark Logo (PNG/WebP)
                  </label>
                  <input
                    id="wm-image-upload"
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/svg+xml"
                    onChange={e => controller.setWatermarkImage(e.target.files?.[0] ?? null)}
                    className="text-[11px] w-full"
                  />
                  {controller.getWatermarkFile().name && (
                    <div className="text-[11px] font-mono text-n1-success-text">
                      Loaded: {controller.getWatermarkFile().name}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex justify-between mb-1">
                  <span>Opacity</span>
                  <span className="font-mono">{Math.round(recipe.watermark.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(recipe.watermark.opacity * 100)}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      watermark: { ...r.watermark, opacity: Number(e.target.value) / 100 },
                    }))
                  }
                  className="w-full"
                />
              </div>

              <div>
                <label htmlFor="wm-pos" className="block text-n1-text-secondary mb-1">Placement Mode</label>
                <select
                  id="wm-pos"
                  value={recipe.watermark.position}
                  onChange={e =>
                    controller.updateRecipe(r => ({
                      ...r,
                      watermark: {
                        ...r.watermark,
                        position: e.target.value as typeof recipe.watermark.position,
                      },
                    }))
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-left">Top Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="center">Center</option>
                  <option value="tiled">Tiled Diagonal Pattern</option>
                  <option value="custom">Custom Position</option>
                </select>
              </div>
            </div>
          )}
        </>
      )}

      {/* 7. PRIVACY & PERMANENT REDACTION */}
      {mode === 'privacy' && (
        <>
          {setModeHeader(
            'Metadata Privacy & Permanent Redaction',
            'Solid masks permanently flatten opaque pixels & strip camera/GPS/thumbnail EXIF.'
          )}
          <div className="space-y-2">
            <label htmlFor="meta-policy-select" className="block font-semibold text-n1-text-secondary">
              Metadata Policy
            </label>
            <select
              id="meta-policy-select"
              value={recipe.metadataPolicy.mode}
              onChange={e => {
                const m = e.target.value as typeof recipe.metadataPolicy.mode;
                controller.updateRecipe(r => ({
                  ...r,
                  metadataPolicy: {
                    ...r.metadataPolicy,
                    mode: m,
                    stripGps: m !== 'preserve-supported',
                    stripCameraDetails: m === 'strip-all',
                    stripTimestamps: m === 'strip-all',
                    stripAuthorAndSoftware: m === 'strip-all',
                    stripEmbeddedThumbnail: m !== 'preserve-supported',
                  },
                }));
              }}
              className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
            >
              <option value="strip-all">Strip All Removable EXIF / XMP / IPTC / GPS</option>
              <option value="strip-location">Strip GPS & Thumbnails · Keep Camera Info</option>
              <option value="preserve-supported">Preserve Supported EXIF (where encoder supports)</option>
              <option value="custom">Custom Selection</option>
            </select>
          </div>

          {deepMeta && (
            <div className="p-3 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle space-y-1.5">
              <div className="font-semibold text-n1-text-primary">Detected Source Metadata</div>
              <div className="grid grid-cols-2 gap-1 text-[11px] font-mono">
                <span>GPS: {deepMeta.hasGps ? 'PRESENT (Risk)' : 'None'}</span>
                <span>Tags: {deepMeta.exif.rawTagsCount}</span>
                <span>XMP: {deepMeta.xmpDetected ? 'Present' : 'No'}</span>
                <span>IPTC: {deepMeta.iptcDetected ? 'Present' : 'No'}</span>
                <span>Thumb: {deepMeta.hasEmbeddedThumbnail ? 'Present' : 'No'}</span>
                <span>ICC: {deepMeta.colorProfileName ?? 'sRGB'}</span>
              </div>

              <label className="flex items-center gap-2 pt-1 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportSensitiveMeta}
                  onChange={e => setExportSensitiveMeta(e.target.checked)}
                />
                <span>Include sensitive GPS/device tags in exported JSON report</span>
              </label>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const rep = buildSafeMetadataExportReport(
                      activeAsset!.name,
                      deepMeta,
                      exportSensitiveMeta
                    );
                    const jsonText = JSON.stringify(rep, null, 2);
                    downloadBlob(
                      new Blob([jsonText], { type: 'application/json' }),
                      `${activeAsset!.name}.metadata.json`
                    );
                  }}
                >
                  Export Meta JSON
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const rep = buildSafeMetadataExportReport(
                      activeAsset!.name,
                      deepMeta,
                      exportSensitiveMeta
                    );
                    onAddMetadataToClipboard(activeAsset!.name, JSON.stringify(rep, null, 2));
                  }}
                >
                  + Shelf Meta
                </Button>
              </div>
            </div>
          )}

          {/* Permanent Redaction Regions */}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-raised space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-n1-text-primary">
                Redaction Masks ({recipe.redaction.regions.length})
              </span>
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  controller.updateRecipe(r => ({
                    ...r,
                    redaction: {
                      enabled: true,
                      regions: [
                        ...r.redaction.regions,
                        {
                          id: `red_${Date.now().toString(36)}`,
                          x: 0.2,
                          y: 0.3,
                          width: 0.45,
                          height: 0.16,
                          mode: 'solid',
                          color: '#000000',
                        },
                      ],
                    },
                    metadataPolicy: {
                      ...r.metadataPolicy,
                      mode: 'strip-all',
                      stripGps: true,
                      stripEmbeddedThumbnail: true,
                      flattenedPrivacyLock: true,
                    },
                  }))
                }
              >
                + Solid Redact Box
              </Button>
            </div>
            <p className="text-[11px] text-n1-text-muted">
              Opaque Solid masks overwrite RGB + Alpha channels permanently and lock metadata scrubbing on export. Blur/pixelate alone are weaker for sensitive text; share only the flattened export copy.
            </p>

            {recipe.redaction.regions.map((reg, idx) => (
              <div key={reg.id} className="p-2.5 rounded-lg border border-n1-border bg-n1-surface-recessed space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold">Mask #{idx + 1}</span>
                  <select
                    aria-label={`Mask ${idx + 1} mode`}
                    value={reg.mode}
                    onChange={e =>
                      controller.updateRecipe(r => ({
                        ...r,
                        redaction: {
                          ...r.redaction,
                          regions: r.redaction.regions.map(item =>
                            item.id === reg.id
                              ? { ...item, mode: e.target.value as 'solid' | 'pixelate' | 'blur' }
                              : item
                          ),
                        },
                      }))
                    }
                    className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-[11px]"
                  >
                    <option value="solid">Permanent Solid Mask</option>
                    <option value="pixelate">Pixelate (Non-Solid)</option>
                    <option value="blur">Blur (Non-Solid)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      controller.updateRecipe(r => ({
                        ...r,
                        redaction: {
                          ...r.redaction,
                          regions: r.redaction.regions.filter(i => i.id !== reg.id),
                        },
                      }))
                    }
                    className="text-n1-danger-text px-1.5 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px] font-mono">
                  {(['x', 'y', 'width', 'height'] as const).map(coord => (
                    <label key={coord} className="block">
                      <span className="uppercase text-n1-text-muted">{coord[0]}%</span>
                      <input
                        type="number"
                        min={coord === 'width' || coord === 'height' ? 5 : 0}
                        max={100}
                        value={Math.round(reg[coord] * 100)}
                        onChange={e => {
                          const val = Math.max(0.05, Math.min(1, Number(e.target.value) / 100));
                          controller.updateRecipe(r => ({
                            ...r,
                            redaction: {
                              ...r.redaction,
                              regions: r.redaction.regions.map(item =>
                                item.id === reg.id ? { ...item, [coord]: val } : item
                              ),
                            },
                          }));
                        }}
                        className="w-full px-1.5 py-1 rounded border border-n1-border bg-n1-surface"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* 8. ANALYZE (DUPLICATES + COLOR PALETTE) */}
      {mode === 'analyze' && (
        <>
          {setModeHeader(
            'Duplicate Scan & Color Palette',
            'Exact SHA-256 identity grouping separated clearly from perceptual dHash similarity + local dominant color clustering.'
          )}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-n1-text-primary">Batch Duplicate & Similarity Scan</span>
              <Button size="sm" variant="primary" onClick={() => void controller.runDuplicateScan()}>
                Scan Queue ({snapshot.assets.length})
              </Button>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>Visual Similarity Threshold</span>
                <span className="font-mono">{snapshot.similarityThresholdPct}%</span>
              </div>
              <input
                type="range"
                min={65}
                max={98}
                value={snapshot.similarityThresholdPct}
                onChange={e => controller.setSimilarityThreshold(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <p className="text-[10px] text-n1-text-muted">{SIMILARITY_DISCLAIMER}</p>

            {snapshot.exactDuplicateGroups.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="font-semibold text-n1-warning-text">
                  Exact Binary Duplicates (SHA-256)
                </div>
                {snapshot.exactDuplicateGroups.map(g => (
                  <div key={g.groupId} className="p-2 rounded border border-n1-warning-border bg-n1-surface text-[11px]">
                    <div className="font-mono font-semibold">{g.groupId} · {(g.byteSize / 1024).toFixed(1)} KB</div>
                    <div className="text-n1-text-secondary truncate">{g.assetNames.join(', ')}</div>
                  </div>
                ))}
              </div>
            )}

            {snapshot.similarityGroups.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="font-semibold text-n1-accent-text">
                  Visually Similar Groups (dHash)
                </div>
                {snapshot.similarityGroups.map(g => (
                  <div key={g.groupId} className="p-2 rounded border border-n1-border bg-n1-surface space-y-1 text-[11px]">
                    <div className="font-mono font-semibold">{g.groupId} ({g.members.length} files)</div>
                    {g.members.map(m => (
                      <div key={m.assetId} className="flex items-center justify-between gap-2">
                        <span className="truncate">{m.name} ({m.similarityScorePct}%)</span>
                        <button
                          type="button"
                          onClick={() => controller.removeAsset(m.assetId)}
                          className="text-n1-danger-text hover:underline shrink-0 cursor-pointer"
                        >
                          Drop from Queue
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {(snapshot.exactDuplicateGroups.length > 0 || snapshot.similarityGroups.length > 0) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const report = JSON.stringify(
                    {
                      generatedAtIso: new Date().toISOString(),
                      disclaimer: SIMILARITY_DISCLAIMER,
                      exactDuplicateGroups: snapshot.exactDuplicateGroups,
                      similarityGroups: snapshot.similarityGroups,
                    },
                    null,
                    2
                  );
                  downloadBlob(
                    new Blob([report], { type: 'application/json' }),
                    'n1-duplicate-similarity-report.json'
                  );
                }}
              >
                Export Duplicate Report (JSON)
              </Button>
            )}
          </div>

          {/* Dominant Palette + Sampled Eyedropper */}
          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-n1-text-primary">Color Picker & Palette</span>
              <Button size="sm" variant="secondary" onClick={() => void controller.extractActivePalette(6)}>
                Extract Dominant
              </Button>
            </div>
            {sampledColor && (
              <div className="flex items-center justify-between gap-2 p-2 rounded-lg border border-n1-border bg-n1-surface">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded border border-n1-border shrink-0"
                    style={{ backgroundColor: sampledColor.hex }}
                  />
                  <div className="min-w-0 font-mono text-[11px]">
                    <div className="font-bold text-n1-text-primary">{sampledColor.hex}</div>
                    <div className="text-n1-text-muted truncate">{sampledColor.rgb} · {sampledColor.hsl}</div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onAddColorToClipboard(`Sampled Color ${sampledColor.hex}`, `${sampledColor.hex}\n${sampledColor.rgb}\n${sampledColor.hsl}`)}
                >
                  + Shelf
                </Button>
              </div>
            )}

            {snapshot.paletteSwatches.length > 0 && (
              <div className="space-y-1.5">
                {snapshot.paletteSwatches.map(sw => (
                  <div key={sw.hex} className="flex items-center justify-between gap-2 p-1.5 rounded border border-n1-border-subtle bg-n1-surface">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-6 h-6 rounded border border-n1-border shrink-0"
                        style={{ backgroundColor: sw.hex }}
                        aria-label={sw.label}
                      />
                      <span className="font-mono text-[11px] truncate">{sw.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddColorToClipboard(`Color ${sw.hex}`, sw.hex)}
                      className="text-[11px] text-n1-accent-text hover:underline shrink-0 cursor-pointer"
                    >
                      + Shelf
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 9. COLLAGE BUILDER */}
      {mode === 'collage' && (
        <>
          {setModeHeader(
            'Local Collage Builder',
            'Combines your selected queue photos into deterministic multi-image grids and strips.'
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: '2-up-horizontal', label: '2-Up Row' },
                { id: '2-up-vertical', label: '2-Up Column' },
                { id: '3-up-grid', label: '3-Up Hero' },
                { id: '4-up-grid', label: '4-Up Grid' },
                { id: 'custom-grid', label: 'Custom R×C' },
              ] as const
            ).map(lay => (
              <button
                key={lay.id}
                type="button"
                onClick={() => controller.setCollageConfig({ mode: lay.id })}
                className={`min-h-[36px] rounded-lg border font-semibold cursor-pointer ${
                  collageConfig.mode === lay.id
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text'
                    : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary'
                }`}
              >
                {lay.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="col-w" className="block text-[11px] text-n1-text-secondary mb-1">Canvas Width</label>
              <input
                id="col-w"
                type="number"
                min={200}
                max={6000}
                value={collageConfig.width}
                onChange={e => controller.setCollageConfig({ width: Math.max(200, Number(e.target.value) || 1200) })}
                className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface-raised font-mono"
              />
            </div>
            <div>
              <label htmlFor="col-h" className="block text-[11px] text-n1-text-secondary mb-1">Canvas Height</label>
              <input
                id="col-h"
                type="number"
                min={200}
                max={6000}
                value={collageConfig.height}
                onChange={e => controller.setCollageConfig({ height: Math.max(200, Number(e.target.value) || 1000) })}
                className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface-raised font-mono"
              />
            </div>
            <div>
              <label htmlFor="col-gap" className="block text-[11px] text-n1-text-secondary mb-1">Spacing (px)</label>
              <input
                id="col-gap"
                type="number"
                min={0}
                max={120}
                value={collageConfig.spacingPx}
                onChange={e => controller.setCollageConfig({ spacingPx: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface-raised font-mono"
              />
            </div>
            <div>
              <label htmlFor="col-fit" className="block text-[11px] text-n1-text-secondary mb-1">Fit Behavior</label>
              <select
                id="col-fit"
                value={collageConfig.fitMode}
                onChange={e => controller.setCollageConfig({ fitMode: e.target.value as 'cover' | 'contain' })}
                className="w-full min-h-[36px] px-2 rounded border border-n1-border bg-n1-surface-raised"
              >
                <option value="cover">Fill Cell (Cover)</option>
                <option value="contain">Fit Whole Image</option>
              </select>
            </div>
          </div>

          <div className="text-[11px] font-mono text-n1-text-muted">
            Active Grid Cells: {computeCollageCellRects(Math.max(1, snapshot.assets.filter(a => a.selected).length), collageConfig).length}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => void controller.buildCollage()}>
              Generate Collage
            </Button>
            {snapshot.collageResultUrl && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const b = controller.getCollageBlob();
                  if (b) {
                    downloadBlob(b, `n1_collage_${collageConfig.width}x${collageConfig.height}.${collageConfig.outputFormat}`);
                  }
                }}
              >
                Download Collage
              </Button>
            )}
          </div>

          {snapshot.collageResultUrl && (
            <div className="p-2 rounded-xl border border-n1-border bg-n1-surface-recessed">
              <img src={snapshot.collageResultUrl} alt="Generated Collage Output" className="w-full rounded-lg object-contain max-h-44" />
            </div>
          )}
        </>
      )}

      {/* 10. EXPORT & NAMING */}
      {mode === 'export' && (
        <>
          {setModeHeader(
            'Batch Naming & Export',
            'Sanitized archive entry names, streaming ZIP packaging, folder preservation, and N1 Lens verification.'
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="exp-prefix" className="block text-[11px] text-n1-text-secondary mb-1">Filename Prefix</label>
              <input
                id="exp-prefix"
                type="text"
                value={exportConfig.prefix}
                placeholder="e.g. web_"
                onChange={e => controller.setExportConfig({ prefix: e.target.value })}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
              />
            </div>
            <div>
              <label htmlFor="exp-suffix" className="block text-[11px] text-n1-text-secondary mb-1">Filename Suffix</label>
              <input
                id="exp-suffix"
                type="text"
                value={exportConfig.suffix}
                placeholder="e.g. _n1"
                onChange={e => controller.setExportConfig({ suffix: e.target.value })}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={exportConfig.preserveOriginalFilename}
                onChange={e => controller.setExportConfig({ preserveOriginalFilename: e.target.checked })}
              />
              <span>Preserve Original Stems</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={exportConfig.addSequentialNumbers}
                onChange={e => controller.setExportConfig({ addSequentialNumbers: e.target.checked })}
              />
              <span>Add Sequential Numbering (_01, _02...)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={exportConfig.preserveFolderStructure}
                onChange={e => controller.setExportConfig({ preserveFolderStructure: e.target.checked })}
              />
              <span>Preserve Relative Folders in ZIP</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={exportConfig.includeManifest}
                onChange={e => controller.setExportConfig({ includeManifest: e.target.checked })}
              />
              <span>Include JSON Processing Manifest</span>
            </label>
          </div>

          <div className="space-y-2 pt-2 border-t border-n1-border-subtle">
            <div className="flex flex-wrap gap-2">
              {activeAsset?.output?.outputBlob && (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => downloadBlob(activeAsset.output!.outputBlob!, activeAsset.output!.outputName)}
                  >
                    Download Output
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onInspectOutputInLens(activeAsset)}
                  >
                    Verify in N1 Lens →
                  </Button>
                </>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={onExportZip}
                disabled={snapshot.assets.filter(a => a.status === 'done').length === 0}
              >
                Export Batch ZIP ({snapshot.assets.filter(a => a.status === 'done').length})
              </Button>
              {capabilities?.fileSystemAccessSupported && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onSaveToFolder}
                  disabled={snapshot.assets.filter(a => a.status === 'done').length === 0}
                >
                  Save to Folder
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
