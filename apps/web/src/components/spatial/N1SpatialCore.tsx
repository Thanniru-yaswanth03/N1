'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTheme } from '../theme-provider';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { useRenderActivity } from '../../hooks/useRenderActivity';
import type { BrandPillar } from '../brand/BrandLogo';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { SceneFallback } from './SceneFallback';
import { cn } from '../../lib/utils';

const LazySpatialCoreCanvas = dynamic(() => import('./SpatialCoreCanvas'), {
  ssr: false,
  loading: () => null,
});

const PILLAR_ITEMS: Array<{
  id: BrandPillar;
  label: string;
  route?: string;
  caption: string;
  activeClass: string;
}> = [
  {
    id: 'core',
    label: 'Core',
    caption: 'Unified zero-account privacy instrument',
    activeClass: 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border',
  },
  {
    id: 'drop',
    label: 'Drop',
    route: '/drop',
    caption: 'Encrypted expiring payloads up to 200 MB',
    activeClass: 'bg-n1-drop-soft text-n1-drop border-n1-drop-border',
  },
  {
    id: 'board',
    label: 'Board',
    route: '/board',
    caption: 'Real-time collaborative canvas rooms',
    activeClass: 'bg-n1-board-soft text-n1-board border-n1-board-border',
  },
  {
    id: 'duel',
    label: 'Duel',
    route: '/duel',
    caption: '60s 1v1 competitive technical quizzes',
    activeClass: 'bg-n1-duel-soft text-n1-duel border-n1-duel-border',
  },
  {
    id: 'tools',
    label: 'Tools',
    route: '/tools',
    caption: '6 browser-local studios, Flow & 32 tools',
    activeClass: 'bg-n1-tools-soft text-n1-tools border-n1-tools-border',
  },
];

/**
 * Flagship N1 Spatial Core container:
 * Renders the crisp PortalSpatialAperture SVG immediately without CLS, then progressively
 * enhances to the adaptive 3D WebGL scene when quality tier and capabilities permit.
 * Always keeps accessible HTML pillar controls and direct studio links outside WebGL.
 */
export function N1SpatialCore({
  className,
  showControls = true,
  compact = false,
  selectedPillar: controlledPillar,
  onSelectPillar,
}: {
  className?: string;
  showControls?: boolean;
  compact?: boolean;
  selectedPillar?: BrandPillar;
  onSelectPillar?: (pillar: BrandPillar) => void;
}) {
  const { resolvedTheme } = useTheme();
  const {
    effectiveLevel,
    presetSpec,
    webglAvailable,
    webglFailed,
    reportWebGLFailure,
    reportWebGLRestored,
    reportFrameWindow,
    heavyWorkloadActive,
  } = useGraphicsQuality();

  const containerRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [internalPillar, setInternalPillar] = useState<BrandPillar>('core');
  const selectedPillar = controlledPillar ?? internalPillar;
  const setSelectedPillar = useCallback(
    (next: BrandPillar) => {
      if (controlledPillar === undefined) {
        setInternalPillar(next);
      }
      onSelectPillar?.(next);
    },
    [controlledPillar, onSelectPillar]
  );
  const [resetNonce, setResetNonce] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [cssPointer, setCssPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    setMounted(true);
  }, []);

  const canUseWebGL = mounted && presetSpec.enableWebGL && webglAvailable && !webglFailed;
  const { isActive } = useRenderActivity(containerRef, canUseWebGL);

  useEffect(() => {
    if (!canUseWebGL) {
      setCanvasReady(false);
    }
  }, [canUseWebGL]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (effectiveLevel === 'reduced-motion') return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      pointerRef.current = { x: nx, y: ny };
      if (!canUseWebGL) {
        setCssPointer({ x: nx, y: ny });
      }
    },
    [effectiveLevel, canUseWebGL]
  );

  const handlePointerLeave = useCallback(() => {
    pointerRef.current = { x: 0, y: 0 };
    if (!canUseWebGL) {
      setCssPointer({ x: 0, y: 0 });
    }
  }, [canUseWebGL]);

  const handleReset = useCallback(() => {
    setSelectedPillar('core');
    pointerRef.current = { x: 0, y: 0 };
    setCssPointer({ x: 0, y: 0 });
    setResetNonce(n => n + 1);
  }, [setSelectedPillar]);

  const activeItem = PILLAR_ITEMS.find(p => p.id === selectedPillar) ?? PILLAR_ITEMS[0]!;

  return (
    <div
      className={cn('space-y-3', className)}
      data-testid="n1-spatial-core"
      data-graphics-level={effectiveLevel}
      data-webgl-active={canUseWebGL && canvasReady ? 'true' : 'false'}
      data-render-paused={!isActive ? 'true' : 'false'}
    >
      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={cn(
          'relative w-full aspect-[4/3] max-w-[460px] mx-auto rounded-2xl border border-n1-border bg-n1-surface/90 overflow-hidden shadow-sm transition-colors duration-200',
          compact && 'max-w-[360px]'
        )}
      >
        {/* Immediate crisp SVG + CSS Fallback Layer (prevents blank viewport or CLS) */}
        <div
          className={cn(
            'absolute inset-0 transition-opacity duration-300',
            canUseWebGL && canvasReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
          )}
        >
          <SceneFallback
            selectedPillar={selectedPillar}
            effectiveLevel={effectiveLevel}
            pointerOffset={cssPointer}
            statusLabel={`Spatial Core rendering in ${effectiveLevel} mode`}
          />
        </div>

        {/* Progressive Lazy-Loaded 3D WebGL Scene */}
        {canUseWebGL && (
          <div
            className={cn(
              'absolute inset-0 transition-opacity duration-300',
              canvasReady ? 'opacity-100' : 'opacity-0'
            )}
          >
            <SceneErrorBoundary
              onError={reportWebGLFailure}
              fallback={
                <SceneFallback
                  selectedPillar={selectedPillar}
                  effectiveLevel="low"
                  pointerOffset={cssPointer}
                />
              }
            >
              <LazySpatialCoreCanvas
                selectedPillar={selectedPillar}
                resolvedTheme={resolvedTheme}
                presetSpec={presetSpec}
                effectiveLevel={effectiveLevel}
                isActive={isActive}
                pointerRef={pointerRef}
                resetNonce={resetNonce}
                onSelectPillar={setSelectedPillar}
                onFrameWindow={(avgMs, p95Ms) => reportFrameWindow(avgMs, p95Ms)}
                onContextLost={reportWebGLFailure}
                onContextRestored={reportWebGLRestored}
                onCanvasCreated={() => setCanvasReady(true)}
              />
            </SceneErrorBoundary>
          </div>
        )}

        {/* Non-blocking status pill overlay (corner) */}
        <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono">
          <span className="px-2 py-0.5 rounded-md bg-n1-surface-elevated/90 border border-n1-border text-n1-text-secondary">
            {canUseWebGL && canvasReady ? `3D • ${presetSpec.label}` : `Vector • ${presetSpec.label}`}
          </span>
          {heavyWorkloadActive && (
            <span className="px-2 py-0.5 rounded-md bg-n1-warning-soft border border-n1-warning-border text-n1-warning-text">
              Worker Yielding
            </span>
          )}
        </div>
      </div>

      {/* Accessible HTML Pillar Switcher + Direct Navigation */}
      {showControls && (
        <div className="max-w-[460px] mx-auto space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5" role="group" aria-label="Explore N1 modules in Spatial Core">
            {PILLAR_ITEMS.map(item => {
              const selected = selectedPillar === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedPillar(item.id)}
                  className={cn(
                    'min-h-[40px] sm:min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors focus-ring cursor-pointer',
                    selected
                      ? item.activeClass
                      : 'border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
                  )}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset Spatial Core camera angle"
              className="min-h-[40px] sm:min-h-[36px] px-2.5 py-1 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed text-xs font-mono text-n1-text-muted hover:text-n1-text-primary transition-colors focus-ring cursor-pointer"
            >
              Reset
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-n1-surface border border-n1-border-subtle text-xs">
            <span className="text-n1-text-secondary truncate">{activeItem.caption}</span>
            {activeItem.route && (
              <Link
                href={activeItem.route}
                className="shrink-0 font-semibold text-n1-accent-text hover:underline focus-ring rounded px-1"
              >
                Open {activeItem.label} →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
