'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { BrandPillar } from '../brand/BrandLogo';
import type { ResolvedTheme } from '../theme-provider';
import type { EffectiveGraphicsLevel, GraphicsQualityPresetSpec } from '../../lib/graphics/types';
import {
  SceneResourceRegistry,
  disposeObject3D,
} from '../../lib/graphics/resource-manager';
import {
  createSpatialCoreFieldMaterial,
  updateSpatialCoreFieldMaterial,
} from '../../lib/graphics/shaders';
import { ThemeAwareLighting } from './ThemeAwareLighting';

const PILLAR_ROTATIONS: Record<BrandPillar, { x: number; y: number }> = {
  core: { x: 0.24, y: 0.52 },
  drop: { x: 0.16, y: 0.05 },
  board: { x: 0.18, y: -1.52 },
  duel: { x: 0.18, y: 1.62 },
  tools: { x: 0.22, y: 3.1 },
};

const PILLAR_COLORS: Record<'dark' | 'light', Record<BrandPillar, string>> = {
  dark: {
    core: '#818cf8',
    drop: '#818cf8',
    board: '#22d3ee',
    duel: '#fb7185',
    tools: '#34d399',
  },
  light: {
    core: '#4f46e5',
    drop: '#4338ca',
    board: '#0e7490',
    duel: '#be123c',
    tools: '#047857',
  },
};

const SATELLITES: Array<{
  pillar: Exclude<BrandPillar, 'core'>;
  pos: [number, number, number];
}> = [
  { pillar: 'drop', pos: [0, 0.35, 1.55] },
  { pillar: 'board', pos: [1.55, 0.15, 0] },
  { pillar: 'duel', pos: [-1.55, -0.15, 0] },
  { pillar: 'tools', pos: [0, -0.35, -1.55] },
];

interface SpatialCoreSceneProps {
  selectedPillar: BrandPillar;
  resolvedTheme: ResolvedTheme;
  presetSpec: GraphicsQualityPresetSpec;
  isActive: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  resetNonce: number;
  onSelectPillar: (pillar: BrandPillar) => void;
  onFrameWindow: (avgMs: number, p95Ms: number) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

function SpatialCoreMeshGroup({
  selectedPillar,
  resolvedTheme,
  presetSpec,
  isActive,
  pointerRef,
  resetNonce,
  onSelectPillar,
  onFrameWindow,
  onContextLost,
  onContextRestored,
}: SpatialCoreSceneProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const innerPrismRef = useRef<THREE.Group>(null);
  const frameSamplesRef = useRef<number[]>([]);
  const lastReportRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const manualSpinRef = useRef(0);
  const lastResetRef = useRef(resetNonce);

  const { gl, invalidate } = useThree();
  const isLight = resolvedTheme === 'light';
  const accentHex = PILLAR_COLORS[resolvedTheme][selectedPillar];

  // Reset orbital offset cleanly when user clicks Reset View
  useEffect(() => {
    if (resetNonce !== lastResetRef.current) {
      lastResetRef.current = resetNonce;
      manualSpinRef.current = 0;
      invalidate();
    }
  }, [resetNonce, invalidate]);

  // WebGL context loss & restoration listeners on active canvas element
  useEffect(() => {
    const canvas = gl.domElement;
    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLost();
    };
    const handleRestored = () => {
      onContextRestored();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
    };
  }, [gl, onContextLost, onContextRestored]);

  // Scene-owned GPU geometries, lines, shader & particle buffers with guaranteed disposal
  const resources = useMemo(() => {
    const reg = new SceneResourceRegistry();

    const coreGeo = reg.track(new THREE.OctahedronGeometry(0.72, 0));
    const corePrismEdgeGeo = reg.track(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.735, 0)));
    const coreCageGeo = reg.track(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.18, 1.18, 1.18)));
    const satGeo = reg.track(
      presetSpec.geometryDetail === 'high'
        ? new THREE.OctahedronGeometry(0.24, 0)
        : new THREE.BoxGeometry(0.32, 0.32, 0.32)
    );
    const satEdgeGeo = reg.track(
      presetSpec.geometryDetail === 'high'
        ? new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.255, 0))
        : new THREE.EdgesGeometry(new THREE.BoxGeometry(0.34, 0.34, 0.34))
    );
    const ringGeo = reg.track(new THREE.PlaneGeometry(3.8, 3.8));

    const pathGeometries = SATELLITES.map(sat =>
      reg.track(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(sat.pos[0], sat.pos[1], sat.pos[2]),
        ])
      )
    );

    const fieldShader = presetSpec.enableShaders
      ? reg.track(
          createSpatialCoreFieldMaterial({
            isLight,
            accentHex,
            secondaryHex: isLight ? '#0e7490' : '#22d3ee',
          })
        )
      : null;

    // Controlled orbital micro-nodes matching preset budget
    let particleGeo: THREE.BufferGeometry | null = null;
    let particleMat: THREE.PointsMaterial | null = null;
    if (presetSpec.particleCount > 0) {
      const count = presetSpec.particleCount;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const radius = 1.65 + (i % 5) * 0.24;
        const y = ((i % 7) - 3) * 0.22;
        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(angle) * radius;
      }
      particleGeo = reg.track(new THREE.BufferGeometry());
      particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      particleMat = reg.track(
        new THREE.PointsMaterial({
          size: isLight ? 0.045 : 0.04,
          color: isLight ? '#4338ca' : '#a59bff',
          transparent: true,
          opacity: isLight ? 0.48 : 0.58,
          depthWrite: false,
        })
      );
    }

    return {
      reg,
      coreGeo,
      corePrismEdgeGeo,
      coreCageGeo,
      satGeo,
      satEdgeGeo,
      ringGeo,
      pathGeometries,
      fieldShader,
      particleGeo,
      particleMat,
    };
  }, [presetSpec.geometryDetail, presetSpec.enableShaders, presetSpec.particleCount, isLight, accentHex]);

  // Dispose every scene resource strictly on rebuild or unmount
  useEffect(() => {
    const currentGroup = rootGroupRef.current;
    return () => {
      resources.reg.disposeAll();
      disposeObject3D(currentGroup);
    };
  }, [resources]);

  useFrame((state, delta) => {
    if (!isActive || !rootGroupRef.current) return;

    const dt = Math.min(delta, 0.08);
    const targetRot = PILLAR_ROTATIONS[selectedPillar];

    if (selectedPillar === 'core') {
      manualSpinRef.current += dt * 0.22;
    }

    const desiredY =
      targetRot.y + (selectedPillar === 'core' ? manualSpinRef.current : 0) + pointerRef.current.x * 0.26;
    const desiredX = targetRot.x - pointerRef.current.y * 0.2;

    rootGroupRef.current.rotation.y = THREE.MathUtils.lerp(rootGroupRef.current.rotation.y, desiredY, 0.08);
    rootGroupRef.current.rotation.x = THREE.MathUtils.lerp(rootGroupRef.current.rotation.x, desiredX, 0.08);

    if (innerPrismRef.current) {
      innerPrismRef.current.rotation.y -= dt * 0.35;
      innerPrismRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.7) * 0.08;
    }

    if (resources.fieldShader) {
      updateSpatialCoreFieldMaterial(resources.fieldShader, {
        elapsed: state.clock.elapsedTime,
        isLight,
        accentHex,
        secondaryHex: isLight ? '#0e7490' : '#22d3ee',
        intensity: selectedPillar === 'core' ? 0.75 : 1.0,
      });
    }

    // Collect bounded frame timing metrics cleanly without setState per frame
    const frameMs = dt * 1000;
    frameSamplesRef.current.push(frameMs);
    const now = performance.now();
    if (now - lastReportRef.current >= 2600 && frameSamplesRef.current.length >= 20) {
      const sorted = [...frameSamplesRef.current].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const avg = sum / sorted.length;
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? avg;
      frameSamplesRef.current = [];
      lastReportRef.current = now;
      onFrameWindow(avg, p95);
    }
  });

  const bodySurfaceHex = isLight ? '#ffffff' : '#141826';
  const wireframeHex = isLight ? '#474f63' : '#636c8a';

  return (
    <>
      <ThemeAwareLighting
        resolvedTheme={resolvedTheme}
        accentHex={accentHex}
        effectiveLevel={presetSpec.level}
      />

      <group ref={rootGroupRef}>
        {/* Outer Precision Frame derived from N1 [N|1] Monogram Bracket */}
        <lineSegments geometry={resources.coreCageGeo}>
          <lineBasicMaterial color={wireframeHex} transparent opacity={isLight ? 0.55 : 0.65} />
        </lineSegments>

        {/* Central Faceted Monolith Crystal Core */}
        <group
          ref={innerPrismRef}
          onClick={e => {
            e.stopPropagation();
            onSelectPillar('core');
          }}
        >
          <mesh geometry={resources.coreGeo}>
            <meshStandardMaterial
              color={bodySurfaceHex}
              emissive={accentHex}
              emissiveIntensity={isLight ? 0.16 : 0.3}
              metalness={isLight ? 0.25 : 0.72}
              roughness={isLight ? 0.28 : 0.2}
              flatShading
            />
          </mesh>
          <lineSegments geometry={resources.corePrismEdgeGeo}>
            <lineBasicMaterial color={accentHex} transparent opacity={isLight ? 0.7 : 0.85} />
          </lineSegments>
        </group>

        {/* Interlocking Architectural Satellite Modules for Drop, Board, Duel & Tools */}
        {SATELLITES.map((sat, idx) => {
          const satColor = PILLAR_COLORS[resolvedTheme][sat.pillar];
          const isSelected = selectedPillar === sat.pillar;
          const scale = isSelected ? 1.24 : 1;

          return (
            <group key={sat.pillar}>
              <lineSegments geometry={resources.pathGeometries[idx]}>
                <lineBasicMaterial
                  color={satColor}
                  transparent
                  opacity={isSelected ? 0.92 : isLight ? 0.42 : 0.5}
                />
              </lineSegments>
              <group
                position={sat.pos}
                scale={scale}
                onClick={e => {
                  e.stopPropagation();
                  onSelectPillar(sat.pillar);
                }}
              >
                <mesh geometry={resources.satGeo}>
                  <meshStandardMaterial
                    color={isSelected ? satColor : bodySurfaceHex}
                    emissive={satColor}
                    emissiveIntensity={isSelected ? (isLight ? 0.35 : 0.65) : isLight ? 0.1 : 0.2}
                    metalness={isLight ? 0.28 : 0.58}
                    roughness={isLight ? 0.32 : 0.28}
                  />
                </mesh>
                <lineSegments geometry={resources.satEdgeGeo}>
                  <lineBasicMaterial color={satColor} transparent opacity={isSelected ? 1 : 0.6} />
                </lineSegments>
              </group>
            </group>
          );
        })}

        {/* Harmonic Shader Coordinate Ring (High / Ultra tiers) */}
        {resources.fieldShader && (
          <mesh
            geometry={resources.ringGeo}
            material={resources.fieldShader}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -1.05, 0]}
          />
        )}

        {/* Calibrated Spatial Micro-Nodes */}
        {resources.particleGeo && resources.particleMat && (
          <points geometry={resources.particleGeo} material={resources.particleMat} />
        )}
      </group>
    </>
  );
}

export default function SpatialCoreCanvas({
  selectedPillar,
  resolvedTheme,
  presetSpec,
  isActive,
  pointerRef,
  resetNonce,
  onSelectPillar,
  onFrameWindow,
  onContextLost,
  onContextRestored,
  onCanvasCreated,
}: SpatialCoreSceneProps & {
  effectiveLevel: EffectiveGraphicsLevel;
  onCanvasCreated?: () => void;
}) {
  return (
    <Canvas
      dpr={[1, presetSpec.maxDpr]}
      frameloop={isActive ? 'always' : 'demand'}
      camera={{ position: [0, 0.6, 4.1], fov: 40, near: 0.1, far: 40 }}
      gl={{
        antialias: presetSpec.level !== 'balanced',
        alpha: true,
        powerPreference: 'default',
        preserveDrawingBuffer: false,
      }}
      style={{ width: '100%', height: '100%', touchAction: 'pan-y' }}
      onCreated={() => {
        onCanvasCreated?.();
      }}
    >
      <SpatialCoreMeshGroup
        selectedPillar={selectedPillar}
        resolvedTheme={resolvedTheme}
        presetSpec={presetSpec}
        isActive={isActive}
        pointerRef={pointerRef}
        resetNonce={resetNonce}
        onSelectPillar={onSelectPillar}
        onFrameWindow={onFrameWindow}
        onContextLost={onContextLost}
        onContextRestored={onContextRestored}
      />
    </Canvas>
  );
}
