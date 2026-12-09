import { AaeParsedData } from './types';

export interface ExperimentalAaeRenderPlan {
  canApplyAny: boolean;
  appliedOperations: string[];
  skippedOpaqueOperations: string[];
  cropNormalized?: { x: number; y: number; width: number; height: number };
  straightenDegrees: number;
  cssFilterString: string;
  disclaimerNote: string;
}

/**
 * Inspects decoded AAE operations and builds an honest, deterministic rendering plan
 * ONLY for parameters explicitly decoded and supported in HTML5 Canvas.
 * Never claims proprietary Apple adjustments were reconstructed when opaque data is present.
 */
export function buildExperimentalAaeRenderPlan(aae?: AaeParsedData | null): ExperimentalAaeRenderPlan {
  if (!aae) {
    return {
      canApplyAny: false,
      appliedOperations: [],
      skippedOpaqueOperations: [],
      straightenDegrees: 0,
      cssFilterString: 'none',
      disclaimerNote: 'No AAE adjustment data present.',
    };
  }

  const appliedOperations: string[] = [];
  const skippedOpaqueOperations: string[] = [];
  let cropNormalized: { x: number; y: number; width: number; height: number } | undefined;
  let straightenDegrees = 0;
  const filters: string[] = [];

  for (const op of aae.operations) {
    if (!op.enabled) continue;

    if (!op.isRenderable) {
      skippedOpaqueOperations.push(op.identifier);
      continue;
    }

    if (op.renderCategory === 'crop') {
      const s = op.settings;
      const x = typeof s.x === 'number' ? s.x : typeof s.xOrigin === 'number' ? s.xOrigin : 0;
      const y = typeof s.y === 'number' ? s.y : typeof s.yOrigin === 'number' ? s.yOrigin : 0;
      const w = typeof s.width === 'number' ? s.width : 1;
      const h = typeof s.height === 'number' ? s.height : 1;

      if (w > 0 && w <= 1 && h > 0 && h <= 1 && x >= 0 && x < 1 && y >= 0 && y < 1) {
        cropNormalized = {
          x,
          y,
          width: Math.min(1 - x, w),
          height: Math.min(1 - y, h),
        };
        appliedOperations.push(`Crop (${Math.round(w * 100)}% × ${Math.round(h * 100)}%)`);
      } else {
        skippedOpaqueOperations.push(`${op.identifier} (non-normalized crop coordinates)`);
      }
      continue;
    }

    if (op.renderCategory === 'straighten') {
      const s = op.settings;
      let deg = 0;
      if (typeof s.straightenAngle === 'number') {
        deg = s.straightenAngle;
      } else if (typeof s.angle === 'number') {
        // Apple CoreImage straighten angles are often radians in [-0.785, 0.785] unless > 2
        deg = Math.abs(s.angle) <= 1.6 ? (s.angle * 180) / Math.PI : s.angle;
      } else if (typeof s.radians === 'number') {
        deg = (s.radians * 180) / Math.PI;
      }
      if (Number.isFinite(deg) && Math.abs(deg) > 0.05 && Math.abs(deg) <= 45) {
        straightenDegrees += deg;
        appliedOperations.push(`Straighten (${deg.toFixed(1)}°)`);
      }
      continue;
    }

    if (op.renderCategory === 'filter') {
      const name = String(op.settings.effectName || op.identifier).toLowerCase();
      if (name.includes('mono') || name.includes('noir')) {
        filters.push('grayscale(100%)');
        if (name.includes('noir')) filters.push('contrast(115%)');
        appliedOperations.push(`Filter (${String(op.settings.effectName || op.identifier)})`);
      } else if (name.includes('sepia')) {
        filters.push('sepia(80%)');
        appliedOperations.push('Filter (Sepia)');
      } else if (name.includes('fade')) {
        filters.push('contrast(90%) brightness(106%) saturate(85%)');
        appliedOperations.push('Filter (Fade approximation)');
      } else {
        skippedOpaqueOperations.push(op.identifier);
      }
      continue;
    }

    skippedOpaqueOperations.push(op.identifier);
  }

  if (aae.rawAdjustmentDataLength > 0 && aae.operations.length === 0) {
    skippedOpaqueOperations.push('Apple proprietary binary adjustmentData');
  }

  const canApplyAny = appliedOperations.length > 0;
  let disclaimerNote = '';

  if (canApplyAny && skippedOpaqueOperations.length > 0) {
    disclaimerNote = `Experimental partial render applied (${appliedOperations.join(', ')}). Proprietary Apple edits (${skippedOpaqueOperations.join(', ')}) cannot be reproduced and were skipped.`;
  } else if (canApplyAny) {
    disclaimerNote = `Experimental render applied (${appliedOperations.join(', ')}). Results are approximate.`;
  } else {
    disclaimerNote =
      'Apple-specific AAE adjustments in this sidecar use opaque binary data or proprietary tonal curves that cannot be reconstructed faithfully in the browser. Converting the unedited original image instead (export the edited photo from Apple Photos if you want Apple’s exact rendered look).';
  }

  return {
    canApplyAny,
    appliedOperations,
    skippedOpaqueOperations,
    cropNormalized,
    straightenDegrees,
    cssFilterString: filters.length > 0 ? filters.join(' ') : 'none',
    disclaimerNote,
  };
}
