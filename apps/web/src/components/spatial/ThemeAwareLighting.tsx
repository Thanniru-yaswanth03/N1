'use client';

import React from 'react';
import type { ResolvedTheme } from '../theme-provider';
import type { EffectiveGraphicsLevel } from '../../lib/graphics/types';

/**
 * Theme-calibrated lighting rig for Three.js / React Three Fiber scenes.
 * Light theme ("Warm Mineral Paper") uses crisp diffuse mineral daylight rather than
 * inverting dark obsidian lighting.
 */
export function ThemeAwareLighting({
  resolvedTheme,
  accentHex,
  effectiveLevel,
}: {
  resolvedTheme: ResolvedTheme;
  accentHex: string;
  effectiveLevel: EffectiveGraphicsLevel;
}) {
  const isLight = resolvedTheme === 'light';
  const shadows = effectiveLevel === 'ultra';

  return (
    <>
      <ambientLight intensity={isLight ? 1.15 : 0.65} color={isLight ? '#f8f7f4' : '#cbd5f5'} />
      <hemisphereLight
        args={[
          isLight ? '#ffffff' : '#6d789f',
          isLight ? '#d8d5cc' : '#0b0e17',
          isLight ? 0.95 : 0.55,
        ]}
      />
      <directionalLight
        position={[4.2, 5.4, 4.8]}
        intensity={isLight ? 1.65 : 1.5}
        color={isLight ? '#fffdf8' : '#eef2ff'}
        castShadow={shadows}
      />
      <pointLight
        position={[-3.4, -1.8, 3.2]}
        intensity={isLight ? 2.4 : 4.2}
        distance={12}
        decay={1.8}
        color={accentHex}
      />
      {effectiveLevel !== 'balanced' && (
        <pointLight
          position={[3.2, 2.2, -3.5]}
          intensity={isLight ? 1.4 : 2.6}
          distance={12}
          decay={2}
          color={isLight ? '#4338ca' : '#22d3ee'}
        />
      )}
    </>
  );
}
