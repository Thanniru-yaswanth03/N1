import type { ColorSwatchResult } from './types';

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgbToHslString(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

interface ColorBucket {
  pixels: Array<[number, number, number]>;
}

/**
 * Deterministic bounded median-cut dominant color extractor (excludes transparent pixels a < 32).
 * Operates over downsampled RGBA ImageData (e.g. <= 160x160) so large photos extract instantaneously.
 */
export function extractDominantPaletteFromRgba(
  rgba: Uint8ClampedArray,
  desiredCount = 6
): ColorSwatchResult[] {
  const count = Math.max(2, Math.min(12, Math.round(desiredCount)));
  const opaquePixels: Array<[number, number, number]> = [];

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] ?? 255;
    if (a < 32) continue;
    opaquePixels.push([rgba[i]!, rgba[i + 1]!, rgba[i + 2]!]);
  }

  if (opaquePixels.length === 0) {
    return [
      {
        hex: '#000000',
        r: 0,
        g: 0,
        b: 0,
        a: 0,
        hsl: 'hsl(0, 0%, 0%)',
        proportionPct: 100,
        label: 'Fully Transparent Canvas (alpha 0)',
      },
    ];
  }

  // Subsample stride if still > 12000 pixels
  const stride = Math.max(1, Math.floor(opaquePixels.length / 12000));
  const sampled: Array<[number, number, number]> = [];
  for (let i = 0; i < opaquePixels.length; i += stride) {
    sampled.push(opaquePixels[i]!);
  }

  const buckets: ColorBucket[] = [{ pixels: sampled }];

  while (buckets.length < count) {
    // Pick bucket with widest channel range and >= 2 pixels
    let splitIdx = -1;
    let bestSpan = -1;
    let splitChannel: 0 | 1 | 2 = 0;

    for (let bi = 0; bi < buckets.length; bi++) {
      const b = buckets[bi]!;
      if (b.pixels.length < 2) continue;
      let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
      for (const px of b.pixels) {
        if (px[0] < rMin) rMin = px[0];
        if (px[0] > rMax) rMax = px[0];
        if (px[1] < gMin) gMin = px[1];
        if (px[1] > gMax) gMax = px[1];
        if (px[2] < bMin) bMin = px[2];
        if (px[2] > bMax) bMax = px[2];
      }
      const rSpan = rMax - rMin;
      const gSpan = gMax - gMin;
      const bSpan = bMax - bMin;
      const maxSpan = Math.max(rSpan, gSpan, bSpan);
      if (maxSpan > bestSpan && maxSpan > 0) {
        bestSpan = maxSpan;
        splitIdx = bi;
        splitChannel = maxSpan === rSpan ? 0 : maxSpan === gSpan ? 1 : 2;
      }
    }

    if (splitIdx === -1) break;
    const target = buckets.splice(splitIdx, 1)[0]!;
    target.pixels.sort((a, b) => a[splitChannel] - b[splitChannel]);
    const mid = Math.floor(target.pixels.length / 2);
    buckets.push(
      { pixels: target.pixels.slice(0, mid) },
      { pixels: target.pixels.slice(mid) }
    );
  }

  const totalSamples = sampled.length;
  const swatches: ColorSwatchResult[] = buckets
    .filter(b => b.pixels.length > 0)
    .map(b => {
      let rSum = 0, gSum = 0, bSum = 0;
      for (const px of b.pixels) {
        rSum += px[0];
        gSum += px[1];
        bSum += px[2];
      }
      const len = b.pixels.length;
      const r = Math.round(rSum / len);
      const g = Math.round(gSum / len);
      const bCh = Math.round(bSum / len);
      const hex = rgbToHex(r, g, bCh);
      const hsl = rgbToHslString(r, g, bCh);
      const proportionPct = Math.max(1, Math.round((len / totalSamples) * 100));
      return {
        hex,
        r,
        g,
        b: bCh,
        a: 255,
        hsl,
        proportionPct,
        label: `${hex} · rgb(${r}, ${g}, ${bCh}) · ${proportionPct}% sampled pixels`,
      };
    })
    .sort((a, b) => b.proportionPct - a.proportionPct);

  // Normalize percentages cleanly & deduplicate identical hexes
  const dedup = new Map<string, ColorSwatchResult>();
  for (const s of swatches) {
    const existing = dedup.get(s.hex);
    if (existing) {
      existing.proportionPct = Math.min(100, existing.proportionPct + s.proportionPct);
      existing.label = `${existing.hex} · rgb(${existing.r}, ${existing.g}, ${existing.b}) · ${existing.proportionPct}% sampled pixels`;
    } else {
      dedup.set(s.hex, s);
    }
  }

  return Array.from(dedup.values()).slice(0, count);
}
