import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import {
  GRAPHICS_PRESET_SPECS,
  INITIAL_ADAPTIVE_PERFORMANCE_STATE,
  computeInitialAutoLevel,
  evaluatePerformanceSample,
  resolveEffectiveGraphics,
} from '../src/lib/graphics/quality-controller';
import {
  clearAllWorkloadsForTest,
  acquireHeavyWorkload,
  getActiveWorkloadIds,
  isHeavyWorkloadActive,
  subscribeHeavyWorkloads,
} from '../src/lib/graphics/workload-coordinator';
import { SceneResourceRegistry, disposeObject3D } from '../src/lib/graphics/resource-manager';
import {
  createSpatialCoreFieldMaterial,
  updateSpatialCoreFieldMaterial,
} from '../src/lib/graphics/shaders';
import type { GraphicsCapabilitySnapshot } from '../src/lib/graphics/types';
import { ThemeProvider } from '../src/components/theme-provider';
import { GraphicsProvider } from '../src/components/spatial/GraphicsProvider';
import { MotionProvider } from '../src/components/motion/MotionProvider';
import { N1SpatialCore } from '../src/components/spatial/N1SpatialCore';
import { SceneFallback } from '../src/components/spatial/SceneFallback';
import { SceneErrorBoundary } from '../src/components/spatial/SceneErrorBoundary';
import { DropTransferVisual } from '../src/components/drop/DropTransferVisual';
import { GraphicsSettingsControl } from '../src/components/spatial/GraphicsSettingsControl';

const DESKTOP_ULTRA_CAPS: GraphicsCapabilitySnapshot = {
  supportsWebGL: true,
  supportsWebGL2: true,
  devicePixelRatio: 2,
  coarsePointer: false,
  viewportWidth: 1440,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  saveData: false,
  prefersReducedMotion: false,
};

describe('N1 2.0 Phase 03: Adaptive 3D, Quality Controller, Resource Lifecycle & Motion', () => {
  beforeEach(() => {
    clearAllWorkloadsForTest();
  });

  describe('1. Capability Scoring & Effective Tier Resolution', () => {
    it('selects ultra on capable wide desktop with WebGL2 and reduced-motion off', () => {
      expect(computeInitialAutoLevel(DESKTOP_ULTRA_CAPS)).toBe('ultra');
    });

    it('treats omitted Safari deviceMemory/concurrency hints conservatively (high/balanced)', () => {
      const safariLike: GraphicsCapabilitySnapshot = {
        supportsWebGL: true,
        supportsWebGL2: true,
        devicePixelRatio: 2,
        coarsePointer: false,
        viewportWidth: 1280,
        hardwareConcurrency: undefined,
        deviceMemory: undefined,
        saveData: false,
        prefersReducedMotion: false,
      };
      expect(computeInitialAutoLevel(safariLike)).toBe('high');
      expect(computeInitialAutoLevel({ ...safariLike, viewportWidth: 390, coarsePointer: true })).toBe(
        'balanced'
      );
    });

    it('drops cleanly to low when WebGL is unavailable or Save-Data is enabled', () => {
      expect(computeInitialAutoLevel({ ...DESKTOP_ULTRA_CAPS, supportsWebGL: false })).toBe('low');
      expect(computeInitialAutoLevel({ ...DESKTOP_ULTRA_CAPS, saveData: true })).toBe('low');
    });

    it('enforces OS prefers-reduced-motion precedence over manual ultra override', () => {
      const res = resolveEffectiveGraphics({
        preference: 'ultra',
        capabilities: { ...DESKTOP_ULTRA_CAPS, prefersReducedMotion: true },
        adaptiveState: INITIAL_ADAPTIVE_PERFORMANCE_STATE,
        webglFailed: false,
        heavyWorkloadActive: false,
      });
      expect(res.targetLevel).toBe('ultra');
      expect(res.effectiveLevel).toBe('reduced-motion');
      expect(res.temporarilyReduced).toBe(true);
      expect(res.reductionReason).toBe('reduced-motion-os');
    });

    it('switches to low SVG fallback cleanly when runtime WebGL context fails', () => {
      const res = resolveEffectiveGraphics({
        preference: 'high',
        capabilities: DESKTOP_ULTRA_CAPS,
        adaptiveState: INITIAL_ADAPTIVE_PERFORMANCE_STATE,
        webglFailed: true,
        heavyWorkloadActive: false,
      });
      expect(res.effectiveLevel).toBe('low');
      expect(res.temporarilyReduced).toBe(true);
      expect(res.reductionReason).toBe('webgl-context-lost');
    });
  });

  describe('2. Deterministic Hysteresis & Performance Adaptation', () => {
    it('ignores isolated single-window frame spikes without oscillating', () => {
      const s1 = evaluatePerformanceSample(
        INITIAL_ADAPTIVE_PERFORMANCE_STATE,
        { avgFrameMs: 36, p95FrameMs: 52, longTaskCount: 0, timestamp: 10000 },
        'ultra'
      );
      expect(s1.degradationSteps).toBe(0);
      expect(s1.consecutiveSlowWindows).toBe(1);

      // Next window recovers -> counter resets with zero downgrade
      const s2 = evaluatePerformanceSample(
        s1,
        { avgFrameMs: 16.5, p95FrameMs: 20, longTaskCount: 0, timestamp: 13000 },
        'ultra'
      );
      expect(s2.degradationSteps).toBe(0);
      expect(s2.consecutiveSlowWindows).toBe(0);
    });

    it('steps down only after sustained slow windows and recovers gradually after cooldown', () => {
      const w1 = evaluatePerformanceSample(
        INITIAL_ADAPTIVE_PERFORMANCE_STATE,
        { avgFrameMs: 34, p95FrameMs: 48, longTaskCount: 0, timestamp: 10000 },
        'ultra'
      );
      const w2 = evaluatePerformanceSample(
        w1,
        { avgFrameMs: 33, p95FrameMs: 46, longTaskCount: 1, timestamp: 15000 },
        'ultra'
      );
      expect(w2.degradationSteps).toBe(1);

      // Immediate fast windows within 14s cooldown must not prematurely recover
      const f1 = evaluatePerformanceSample(
        w2,
        { avgFrameMs: 15, p95FrameMs: 17, longTaskCount: 0, timestamp: 18000 },
        'high'
      );
      const f2 = evaluatePerformanceSample(
        f1,
        { avgFrameMs: 15, p95FrameMs: 17, longTaskCount: 0, timestamp: 21000 },
        'high'
      );
      const f3Early = evaluatePerformanceSample(
        f2,
        { avgFrameMs: 15, p95FrameMs: 17, longTaskCount: 0, timestamp: 24000 },
        'high'
      );
      expect(f3Early.degradationSteps).toBe(1);

      // Once recovery cooldown (> 14s from 15000 = > 29000) passes with 3+ fast windows, recover 1 tier
      const f4Recovered = evaluatePerformanceSample(
        f3Early,
        { avgFrameMs: 15, p95FrameMs: 17, longTaskCount: 0, timestamp: 31000 },
        'high'
      );
      expect(f4Recovered.degradationSteps).toBe(0);
    });
  });

  describe('3. Computational Workload Coordination', () => {
    it('tracks overlapping worker acquisitions and steps down 3D quality during heavy jobs', () => {
      const updates: number[] = [];
      const unsub = subscribeHeavyWorkloads(ids => updates.push(ids.length));

      const releaseImg = acquireHeavyWorkload('image-converter');
      const releasePdf = acquireHeavyWorkload('pdf-builder');
      expect(isHeavyWorkloadActive()).toBe(true);
      expect(getActiveWorkloadIds()).toEqual(['image-converter', 'pdf-builder']);

      const duringBatch = resolveEffectiveGraphics({
        preference: 'ultra',
        capabilities: DESKTOP_ULTRA_CAPS,
        adaptiveState: INITIAL_ADAPTIVE_PERFORMANCE_STATE,
        webglFailed: false,
        heavyWorkloadActive: isHeavyWorkloadActive(),
      });
      expect(duringBatch.effectiveLevel).toBe('balanced');
      expect(duringBatch.temporarilyReduced).toBe(true);
      expect(duringBatch.reductionReason).toBe('heavy-workload');

      // Releasing only one keeps heavy flag active; releasing both resumes target quality
      releaseImg();
      releaseImg(); // idempotent double release check
      expect(isHeavyWorkloadActive()).toBe(true);

      releasePdf();
      expect(isHeavyWorkloadActive()).toBe(false);
      expect(updates[updates.length - 1]).toBe(0);
      unsub();
    });
  });

  describe('4. GPU Resource Disposal & Custom Shader Portability', () => {
    it('disposes scene-owned geometries/materials/textures while sparing shared resources', () => {
      const reg = new SceneResourceRegistry();
      let sharedDisposed = false;
      let ownedDisposed = false;

      const sharedResource = {
        dispose: () => {
          sharedDisposed = true;
        },
      };
      const ownedResource = {
        dispose: () => {
          ownedDisposed = true;
        },
      };

      reg.track(ownedResource);
      reg.track({
        dispose: () => {
          throw new Error('simulated gpu error');
        },
      });
      expect(reg.size).toBe(2);
      reg.disposeAll();
      expect(ownedDisposed).toBe(true);
      expect(reg.size).toBe(0);

      // Verify Object3D subtree traversal respects sharedGuard
      const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
      const originalSharedDispose = sharedGeo.dispose.bind(sharedGeo);
      sharedGeo.dispose = () => {
        sharedDisposed = true;
        originalSharedDispose();
      };
      const ownedGeo = new THREE.BoxGeometry(1, 1, 1);
      let meshGeoDisposed = false;
      const origOwnedDispose = ownedGeo.dispose.bind(ownedGeo);
      ownedGeo.dispose = () => {
        meshGeoDisposed = true;
        origOwnedDispose();
      };

      const sharedMat = new THREE.MeshBasicMaterial();
      const ownedMat = new THREE.MeshBasicMaterial();
      const group = new THREE.Group();
      group.add(new THREE.Mesh(sharedGeo, sharedMat));
      group.add(new THREE.Mesh(ownedGeo, ownedMat));

      const guard = new WeakSet<object>([sharedGeo, sharedMat, sharedResource]);
      disposeObject3D(group, guard);

      expect(sharedDisposed).toBe(false);
      expect(meshGeoDisposed).toBe(true);
      sharedGeo.dispose();
      sharedMat.dispose();
    });

    it('compiles portable GLSL shaders without fwidth and updates Light/Dark uniforms cleanly', () => {
      const shader = createSpatialCoreFieldMaterial({
        isLight: false,
        accentHex: '#818cf8',
        secondaryHex: '#22d3ee',
      });
      expect(shader.fragmentShader).not.toContain('fwidth');
      expect(shader.uniforms.uIsLight?.value).toBe(0);

      updateSpatialCoreFieldMaterial(shader, {
        elapsed: 1.5,
        isLight: true,
        accentHex: '#4338ca',
        secondaryHex: '#0e7490',
        intensity: 0.9,
      });
      expect(shader.uniforms.uIsLight?.value).toBe(1);
      expect(shader.uniforms.uTime?.value).toBe(1.5);
      shader.dispose();
    });
  });

  describe('5. SSR Fallback Integrity & Component Render Safety', () => {
    it('renders N1SpatialCore, Fallback, DropTransferVisual & GraphicsSettingsControl cleanly under SSR', () => {
      const html = renderToStaticMarkup(
        React.createElement(
          ThemeProvider,
          null,
          React.createElement(
            GraphicsProvider,
            null,
            React.createElement(
              MotionProvider,
              null,
              React.createElement(N1SpatialCore, null),
              React.createElement(SceneFallback, { selectedPillar: 'board', effectiveLevel: 'low' }),
              React.createElement(SceneErrorBoundary, {
                fallback: React.createElement(SceneFallback),
                children: React.createElement('div', null, 'healthy'),
              }),
              React.createElement(DropTransferVisual, {
                stage: 'transferring',
                progressPct: 64,
                itemCount: 3,
              }),
              React.createElement(GraphicsSettingsControl, { variant: 'panel' })
            )
          )
        )
      );

      expect(html).toContain('data-testid="n1-spatial-core"');
      expect(html).toContain('Transferring • 64%');
      expect(html).toContain('Adaptive 3D &amp; Motion Quality');
      expect(html).toContain('<svg');
      expect(GRAPHICS_PRESET_SPECS['reduced-motion'].continuousRender).toBe(false);
    });
  });
});
