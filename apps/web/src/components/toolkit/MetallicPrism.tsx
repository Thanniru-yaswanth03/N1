'use client';

import React, { useCallback, useRef, useState } from 'react';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { TkIcon } from './ToolkitIcons';

const FRAME_COUNT = 24;
const PRELOAD_ORDER = [
  1, 23, 2, 22, 3, 21, 4, 20, 5, 19, 6, 18, 7, 17, 8, 16, 9, 15, 10, 14, 11, 13, 12,
];

function frameUrl(index: number): string {
  return `/prism/${String(index).padStart(2, '0')}.webp`;
}

/**
 * Interactive 24-frame machined metallic silver & orange N1 prism.
 * Loads only 00.webp on initial render; additional frames stream lazily on first
 * drag, click, or arrow-key interaction. Respects reduced-motion & low-power presets.
 */
export function MetallicPrism() {
  const { effectiveLevel } = useGraphicsQuality();
  const isStaticMode = effectiveLevel === 'reduced-motion';

  const [frame, setFrame] = useState(0);
  const [src, setSrc] = useState(frameUrl(0));
  const cacheRef = useRef<Map<number, HTMLImageElement>>(new Map());
  const startedRef = useRef(false);
  const frameRef = useRef(0);
  const dragRef = useRef<{ x: number; start: number } | null>(null);
  const movedRef = useRef(false);

  const ensureFrame = useCallback((idx: number) => {
    const existing = cacheRef.current.get(idx);
    if (existing) {
      if (existing.complete && existing.naturalWidth > 0 && frameRef.current === idx) {
        setSrc(existing.src);
      }
      return existing;
    }
    const img = new Image();
    img.onload = () => {
      if (frameRef.current === idx) {
        setSrc(img.src);
      }
    };
    img.src = frameUrl(idx);
    cacheRef.current.set(idx, img);
    return img;
  }, []);

  const rotateTo = useCallback(
    (next: number) => {
      const wrapped = ((next % FRAME_COUNT) + FRAME_COUNT) % FRAME_COUNT;
      frameRef.current = wrapped;
      setFrame(wrapped);

      const loaded = ensureFrame(wrapped);
      if (loaded.complete && loaded.naturalWidth > 0) {
        setSrc(loaded.src);
      }

      if (!startedRef.current && effectiveLevel !== 'low' && !isStaticMode) {
        startedRef.current = true;
        PRELOAD_ORDER.forEach(i => {
          ensureFrame(i);
        });
      }
    },
    [effectiveLevel, ensureFrame, isStaticMode]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (isStaticMode || e.button !== 0) return;
    dragRef.current = { x: e.clientX, start: frameRef.current };
    movedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current || isStaticMode) return;
    const dx = e.clientX - dragRef.current.x;
    if (Math.abs(dx) > 4) {
      movedRef.current = true;
      rotateTo(dragRef.current.start + Math.round(dx / 10));
    }
  };

  const handlePointerEnd = () => {
    dragRef.current = null;
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isStaticMode) return;
    if (!movedRef.current || e.detail === 0) {
      rotateTo(frameRef.current + 4);
    }
    movedRef.current = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isStaticMode) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      rotateTo(frameRef.current + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };

  return (
    <div className="n1-tk-visual">
      <div className="n1-tk-lens" aria-hidden="true">
        <div className="n1-tk-axis" />
        <div className="n1-tk-arc" />
        <div className="n1-tk-dash" />
        <div className="n1-tk-foot" />
      </div>

      <button
        id="n1-prism-btn"
        type="button"
        data-frame={frame}
        aria-label={
          isStaticMode
            ? 'N1 metallic prism'
            : 'Rotate the N1 prism. Drag or use left and right arrow keys.'
        }
        aria-describedby={isStaticMode ? undefined : 'n1-rotate-note'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className="n1-tk-prism-btn"
        style={{ cursor: isStaticMode ? 'default' : undefined }}
      >
        <img
          src={src}
          alt="Layered machined silver prism with a translucent orange core"
          width={1024}
          height={1024}
          draggable={false}
          className="n1-tk-prism-img"
        />
      </button>

      {!isStaticMode && (
        <span id="n1-rotate-note" className="n1-tk-rotate-note font-mono">
          <TkIcon name="Rotate3d" size={17} />
          <span>Drag to rotate</span>
        </span>
      )}
    </div>
  );
}
