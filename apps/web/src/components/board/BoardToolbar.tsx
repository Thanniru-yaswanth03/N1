'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BoardShapeType } from '@n1/shared';
import { BoardIcons } from './BoardIcons';

export type CanvasTool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'shape'
  | 'arrow'
  | 'text'
  | 'sticky';

export interface BoardToolbarProps {
  activeTool: CanvasTool;
  setActiveTool: (tool: CanvasTool) => void;
  activeColor: string;
  setActiveColor: (color: string) => void;
  strokeWidth: number;
  setStrokeWidth: (w: number) => void;
  activeShape: BoardShapeType;
  setActiveShape: (shape: BoardShapeType) => void;
  zoom: number;
  setZoom: (fn: (prev: number) => number) => void;
  resetZoom: () => void;
  onFitToScreen?: () => void;
  canEdit?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const PALETTE = [
  { name: 'Orange', hex: '#ff8048' },
  { name: 'Chalk', hex: '#e8e8e6' },
  { name: 'Graphite', hex: '#28292b' },
  { name: 'Slate', hex: '#94a3b8' },
  { name: 'Emerald', hex: '#34d399' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Gold', hex: '#fbbf24' },
  { name: 'Rose', hex: '#f43f5e' },
];

const SHAPES: Array<{ id: BoardShapeType; label: string }> = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded-rectangle', label: 'Rounded rect' },
  { id: 'circle', label: 'Circle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'star', label: 'Star' },
];

const TOOL_HINTS: Record<CanvasTool, string> = {
  hand: 'Drag to move the board',
  select: 'Click an item to select or move',
  pen: 'Draw freely on the board',
  highlighter: 'Highlight notes or diagrams',
  shape: 'Drag to draw a shape',
  arrow: 'Drag to connect two points',
  text: 'Click anywhere to add text',
  sticky: 'Click anywhere to add a sticky note',
  eraser: 'Click or drag across marks to erase',
};

export function BoardToolbar({
  activeTool,
  setActiveTool,
  activeColor,
  setActiveColor,
  strokeWidth,
  setStrokeWidth,
  activeShape,
  setActiveShape,
  zoom,
  setZoom,
  resetZoom,
  onFitToScreen,
  canEdit = true,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: BoardToolbarProps) {
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [customHex, setCustomHex] = useState(activeColor);
  const dockRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setCustomHex(activeColor);
  }, [activeColor]);

  useEffect(() => {
    if (!canEdit && activeTool !== 'select' && activeTool !== 'hand') {
      setActiveTool('hand');
    }
  }, [canEdit, activeTool, setActiveTool]);

  useEffect(() => {
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setShapeMenuOpen(false);
        setColorOpen(false);
      }
    };
    if (shapeMenuOpen || colorOpen) {
      document.addEventListener('pointerdown', onOutside);
    }
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [shapeMenuOpen, colorOpen]);

  return (
    <>
      {/* ── Floating Left Drawing Palette (top-center horizontal on narrow/landscape) ── */}
      <nav
        ref={dockRef}
        aria-label={canEdit ? 'Drawing tools' : 'Viewer navigation controls'}
        className="n1-board-palette select-none"
      >
        {!canEdit ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTool('hand')}
              aria-label="Pan board"
              aria-pressed={activeTool === 'hand'}
              title="Pan board"
              className="n1-board-btn"
            >
              <BoardIcons.Move />
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              aria-label="Select item"
              aria-pressed={activeTool === 'select'}
              title="Select item"
              className="n1-board-btn"
            >
              <BoardIcons.MousePointer2 />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'select' ? 'hand' : 'select')}
              aria-label={activeTool === 'hand' ? 'Pan board' : 'Select or move'}
              aria-pressed={activeTool === 'select' || activeTool === 'hand'}
              title={activeTool === 'hand' ? 'Pan board (click for Select)' : 'Select / Move (click for Pan)'}
              className="n1-board-btn"
            >
              {activeTool === 'hand' ? <BoardIcons.Move /> : <BoardIcons.MousePointer2 />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'pen' ? 'highlighter' : 'pen')}
              aria-label={activeTool === 'highlighter' ? 'Highlighter' : 'Pen'}
              aria-pressed={activeTool === 'pen' || activeTool === 'highlighter'}
              title={activeTool === 'pen' ? 'Pen (click for Highlighter)' : 'Pen (P)'}
              className="n1-board-btn"
            >
              {activeTool === 'highlighter' ? <BoardIcons.Highlighter /> : <BoardIcons.Pencil />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setActiveTool('shape');
                  setShapeMenuOpen(v => !v);
                  setColorOpen(false);
                }}
                aria-label="Shapes and arrows"
                aria-pressed={activeTool === 'shape' || activeTool === 'arrow'}
                title="Shapes & arrows (R)"
                className="n1-board-btn"
              >
                {activeTool === 'arrow' ? <BoardIcons.ArrowRight /> : <BoardIcons.Square />}
              </button>

              {shapeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Shapes and arrows"
                  className="n1-board-tool-popover n1-board-tool-popover-top w-[184px] max-w-[calc(100vw-24px)] p-1.5 rounded-xl shadow-2xl z-[60] space-y-0.5"
                  style={{
                    backgroundColor: 'var(--n1b-panel)',
                    border: '1px solid var(--n1b-line)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTool('arrow');
                      setShapeMenuOpen(false);
                    }}
                    className="n1-board-btn w-full !justify-start px-3 min-h-[36px] text-xs"
                    style={{
                      backgroundColor: activeTool === 'arrow' ? 'var(--n1b-ctrl)' : 'transparent',
                    }}
                  >
                    <BoardIcons.ArrowRight size={16} />
                    <span>Arrow</span>
                  </button>
                  {SHAPES.map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setActiveShape(s.id);
                        setActiveTool('shape');
                        setShapeMenuOpen(false);
                      }}
                      className="n1-board-btn w-full !justify-start px-3 min-h-[36px] text-xs"
                      style={{
                        backgroundColor:
                          activeTool === 'shape' && activeShape === s.id
                            ? 'var(--n1b-ctrl)'
                            : 'transparent',
                      }}
                    >
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'text' ? 'sticky' : 'text')}
              aria-label={activeTool === 'sticky' ? 'Sticky note' : 'Add text'}
              aria-pressed={activeTool === 'text' || activeTool === 'sticky'}
              title={activeTool === 'text' ? 'Text (click for Sticky note)' : 'Text (T)'}
              className="n1-board-btn"
            >
              {activeTool === 'sticky' ? <BoardIcons.StickyNote /> : <BoardIcons.Type />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('eraser')}
              aria-label="Eraser"
              aria-pressed={activeTool === 'eraser'}
              title="Erase marks (E)"
              className="n1-board-btn"
            >
              <BoardIcons.Eraser />
            </button>

            <span className="n1-board-divider" aria-hidden="true" />

            <div className="relative">
              <button
                type="button"
                id="board-ink-color-btn"
                onClick={() => {
                  setColorOpen(v => !v);
                  setShapeMenuOpen(false);
                }}
                aria-label="Pen color and width"
                aria-expanded={colorOpen}
                title="Pen color and width"
                className="n1-board-btn"
              >
                <span
                  className="w-[18px] h-[18px] rounded-full block"
                  style={{
                    backgroundColor: activeColor,
                    boxShadow: '0 0 0 2px var(--n1b-bar), 0 0 0 3px var(--n1b-line)',
                  }}
                />
              </button>

              {colorOpen && (
                <div
                  role="dialog"
                  aria-label="Pen color and width"
                  className="n1-board-tool-popover n1-board-tool-popover-bottom w-[240px] max-w-[calc(100vw-24px)] p-3 rounded-xl shadow-2xl z-[60] space-y-3"
                  style={{
                    backgroundColor: 'var(--n1b-panel)',
                    border: '1px solid var(--n1b-line)',
                  }}
                >
                  <div className="grid grid-cols-4 gap-2">
                    {PALETTE.map(p => (
                      <button
                        key={p.hex}
                        type="button"
                        aria-label={p.name}
                        title={p.name}
                        onClick={() => {
                          setActiveColor(p.hex);
                          setCustomHex(p.hex);
                        }}
                        className="w-8 h-8 rounded-full mx-auto cursor-pointer transition-transform hover:scale-105"
                        style={{
                          backgroundColor: p.hex,
                          boxShadow:
                            activeColor.toLowerCase() === p.hex.toLowerCase()
                              ? '0 0 0 2px var(--n1b-panel), 0 0 0 4px var(--n1b-flame)'
                              : '0 0 0 1px var(--n1b-line)',
                        }}
                      />
                    ))}
                  </div>

                  <div
                    className="flex items-center gap-2 pt-2"
                    style={{ borderTop: '1px solid var(--n1b-hair)' }}
                  >
                    <input
                      type="color"
                      aria-label="Custom color picker"
                      value={
                        activeColor.startsWith('#') && activeColor.length === 7
                          ? activeColor
                          : '#ff8048'
                      }
                      onChange={e => {
                        setActiveColor(e.target.value);
                        setCustomHex(e.target.value);
                      }}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      maxLength={7}
                      aria-label="Hex color code"
                      value={customHex}
                      onChange={e => {
                        const val = e.target.value;
                        setCustomHex(val);
                        if (/^#[0-9a-fA-F]{6}$/.test(val)) setActiveColor(val);
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded-md font-mono text-xs uppercase"
                      style={{
                        backgroundColor: 'var(--n1b-paper)',
                        border: '1px solid var(--n1b-line)',
                        color: 'var(--n1b-ink)',
                      }}
                    />
                  </div>

                  <div
                    className="flex items-center justify-between gap-1.5 pt-2"
                    style={{ borderTop: '1px solid var(--n1b-hair)' }}
                  >
                    {[2, 4, 8].map(w => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setStrokeWidth(w)}
                        className="n1-board-btn flex-1 !min-h-[34px] text-xs font-mono border"
                        style={{
                          borderColor:
                            strokeWidth === w ? 'var(--n1b-ink)' : 'var(--n1b-line)',
                          backgroundColor:
                            strokeWidth === w ? 'var(--n1b-ctrl)' : 'transparent',
                        }}
                      >
                        {w}px
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </nav>

      {/* ── Bottom Floating History / Hint / Zoom Row ── */}
      <div
        className="absolute left-3 right-3 sm:left-[clamp(12px,1.65vw,32px)] sm:right-[clamp(12px,1.65vw,32px)] bottom-[max(12px,env(safe-area-inset-bottom,0px))] sm:bottom-5 flex items-center justify-between gap-3 pointer-events-none z-30"
      >
        <div className="n1-board-float-pill pointer-events-auto">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo || !canEdit}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="n1-board-btn w-9 h-[34px] p-0"
          >
            <BoardIcons.Undo2 />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo || !canEdit}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className="n1-board-btn w-9 h-[34px] p-0"
          >
            <BoardIcons.Redo2 />
          </button>
        </div>

        <span
          className="hidden lg:inline text-[13px] text-center select-none"
          style={{ color: 'var(--n1b-soft)' }}
        >
          {canEdit ? TOOL_HINTS[activeTool] : 'Only hosts can edit'}
        </span>

        <div className="n1-board-float-pill pointer-events-auto">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(0.25, Math.round((z - 0.1) * 10) / 10))}
            aria-label="Zoom out"
            title="Zoom out"
            className="n1-board-btn w-9 h-[34px] p-0"
          >
            <BoardIcons.Minus />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            aria-label="Reset zoom"
            title="Reset zoom"
            className="n1-board-btn w-[56px] h-[34px] p-0 font-mono text-[13px] font-normal"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(3.0, Math.round((z + 0.1) * 10) / 10))}
            aria-label="Zoom in"
            title="Zoom in"
            className="n1-board-btn w-9 h-[34px] p-0"
          >
            <BoardIcons.Plus />
          </button>
          {onFitToScreen && (
            <button
              type="button"
              onClick={onFitToScreen}
              aria-label="Fit board"
              title="Fit board"
              className="n1-board-btn w-9 h-[34px] p-0"
            >
              <BoardIcons.Scan />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
