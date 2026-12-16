'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { TOOLS, TOOL_CATEGORIES } from '../../lib/tools-data';
import { ToolCategory } from '../../types/tool';
import { ToolCard } from '../../components/tools/ToolCard';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { PillarMotif } from '../../components/brand/Graphics';
import { WorkspaceContainer } from '../../components/shell/WorkspacePrimitives';
import {
  toggleFavoriteTool,
  useActivityPreferences,
} from '../../lib/preferences/activity-store';

const VIEW_MODE_STORAGE_KEY = 'n1_tools_view_mode';

const PLANNED_STUDIOS: Array<{
  phase: string;
  name: string;
  summary: string;
  href?: string;
}> = [
  {
    phase: 'Phase 08 · Live',
    name: 'Image Studio',
    summary: 'Non-destructive crop, resize, filters, target compression, watermarks, redaction, duplicates, palette & collage.',
    href: '/studio/image',
  },
  {
    phase: 'Phase 09 · Live',
    name: 'PDF Studio',
    summary: 'Merge, split, reorder, rotate, image/PDF convert, extract text, optimize, annotate, visually sign & scrub metadata.',
    href: '/studio/pdf',
  },
  {
    phase: 'Phase 10 · Live',
    name: 'Developer Studio',
    summary: 'Data transforms (JSON/YAML/TOML/XML/CSV/TS), isolated code sandbox, browser API client, SQLite WASM, diff, JWT, logs & diagrams.',
    href: '/studio/developer',
  },
  {
    phase: 'Phase 11 · Live',
    name: 'File Studio',
    summary: 'Non-destructive batch rename, safe ZIP manager, folder analytics, SHA-256 duplicates, integrity manifests, encoding normalization & AES-GCM encryption.',
    href: '/studio/file',
  },
  {
    phase: 'Phase 12 · Live',
    name: 'Local OCR Studio',
    summary: 'On-device Tesseract.js WASM OCR for English, Hindi & Telugu images and scanned PDFs with region crop, preprocessing, bounding boxes & searchable PDF export.',
    href: '/studio/ocr',
  },
  {
    phase: 'Phase 13 · Live',
    name: 'Audio & Video Studio',
    summary: 'Browser-local trimming, volume/normalize/fades, MP3/WAV/WebM/MP4/GIF transcoding, frame/audio extraction, mic/screen capture & SRT/VTT subtitles.',
    href: '/studio/media',
  },
  {
    phase: 'Phase 14 · Live',
    name: 'N1 Flow Automation',
    summary: 'Visual DAG workflow composer chaining local Image, PDF, Developer, File, OCR & Audio/Video steps with conditional branching, retry & JSON portability.',
    href: '/flow',
  },
  {
    phase: 'Phase 13',
    name: 'Audio & Video Studio',
    summary: 'Isolated browser-local trimming, waveform inspection, and media extraction.',
  },
];

function ToolsCatalogContent() {
  const searchParams = useSearchParams();
  const initialCategory = (searchParams?.get('category') as ToolCategory) || 'all';

  const [activeCategory, setActiveCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const { favorites, recentTools: recentlyUsed } = useActivityPreferences();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const savedMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (savedMode === 'grid' || savedMode === 'list') {
        setViewMode(savedMode);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSetViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  // Sync category param if URL changes
  useEffect(() => {
    const cat = searchParams?.get('category');
    if (cat) {
      setActiveCategory(cat);
    }
  }, [searchParams]);

  const toggleFavorite = (slug: string) => {
    toggleFavoriteTool(slug);
  };

  // Focus local filter via '/'; leave Ctrl+K / Cmd+K cleanly for the Global Command Center
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !isTyping && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filteredTools = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    let list = TOOLS.filter(tool => {
      const matchesCategory =
        activeCategory === 'all'
          ? true
          : activeCategory === 'favorites'
          ? favorites.includes(tool.slug)
          : activeCategory === 'recent'
          ? recentlyUsed.includes(tool.slug)
          : tool.category === activeCategory;

      if (!matchesCategory) return false;

      if (!q) return true;

      const inTitle = tool.title.toLowerCase().includes(q);
      const inDesc = tool.shortDescription.toLowerCase().includes(q);
      const inTags = tool.tags.some(t => t.toLowerCase().includes(q));

      return inTitle || inDesc || inTags;
    });

    if (activeCategory === 'recent') {
      list = [...list].sort(
        (a, b) => recentlyUsed.indexOf(a.slug) - recentlyUsed.indexOf(b.slug)
      );
    }

    return list;
  }, [searchQuery, activeCategory, favorites, recentlyUsed]);

  return (
    <WorkspaceContainer size="wide" className="py-6 sm:py-8">
      {/* ── Breadcrumbs ── */}
      <div className="mb-4">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Tools' }]} />
      </div>

      {/* ── Compact Workbench Header ── */}
      <div className="mb-8 rounded-2xl border border-n1-border bg-n1-surface p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <PillarMotif pillar="tools" size="sm" />
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-n1-tools-soft text-n1-tools border border-n1-tools-border">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span>{TOOLS.length} Offline-First Utilities</span>
            </div>
          </div>
          <h1 className="type-title font-bold tracking-tight text-n1-text-primary">
            Developer <span className="text-n1-tools">Toolbox</span>
          </h1>
          <p className="text-xs sm:text-sm text-n1-text-secondary leading-relaxed">
            High-performance utilities, formatters, calculators, and batch image processors executing 100% inside your browser. Zero server uploads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/inspect"
            className="min-h-[38px] px-3 rounded-xl border border-n1-tools-border bg-n1-tools-soft text-xs font-semibold text-n1-tools inline-flex items-center focus-ring"
          >
            N1 Lens (Inspect)
          </Link>
          <Link
            href="/workspace"
            className="min-h-[38px] px-3 rounded-xl border border-n1-border bg-n1-surface-raised hover:border-n1-accent-border text-xs font-semibold text-n1-text-primary inline-flex items-center focus-ring"
          >
            Multi-Tool Workspace
          </Link>
          <Link
            href="/dashboard"
            className="min-h-[38px] px-3 rounded-xl border border-n1-border bg-n1-surface-raised hover:border-n1-accent-border text-xs font-semibold text-n1-text-primary inline-flex items-center focus-ring"
          >
            Dashboard
          </Link>

          <span
            data-testid="tools-result-count"
            className="text-xs font-mono px-3 py-2 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-secondary"
          >
            Showing <strong className="text-n1-text-primary">{filteredTools.length}</strong> of {TOOLS.length}
          </span>

          <div
            role="group"
            aria-label="Tools layout mode"
            className="inline-flex items-center p-1 rounded-xl border border-n1-border bg-n1-surface-recessed"
          >
            <button
              type="button"
              onClick={() => handleSetViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-ring ${
                viewMode === 'grid'
                  ? 'bg-n1-surface-elevated text-n1-text-primary shadow-n1-sm'
                  : 'text-n1-text-secondary hover:text-n1-text-primary'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-ring ${
                viewMode === 'list'
                  ? 'bg-n1-surface-elevated text-n1-text-primary shadow-n1-sm'
                  : 'text-n1-text-secondary hover:text-n1-text-primary'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {/* ── Search & Filter Controls ── */}
      <div className="space-y-5 mb-8">
        {/* Search Bar */}
        <div className="relative max-w-2xl mx-auto">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-n1-text-muted">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search browser tools"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search tools by name, tag, or function (e.g. JSON, JWT, PDF, EMI, QR)..."
            className="w-full pl-12 pr-20 py-3 min-h-[48px] rounded-2xl border border-n1-border bg-n1-surface text-base sm:text-sm text-n1-text-primary shadow-n1-sm focus:outline-none focus:border-n1-tools focus:ring-2 focus:ring-n1-tools/20 transition-all placeholder-n1-text-muted"
          />
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-1.5">
            {(searchQuery || activeCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory('all');
                }}
                className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer focus-ring"
              >
                Clear
              </button>
            )}
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-n1-surface-raised border border-n1-border-subtle text-n1-text-muted pointer-events-none">
              /
            </kbd>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => setActiveCategory('all')}
            className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold border transition-all ${
              activeCategory === 'all'
                ? 'border-n1-tools-border bg-n1-tools-soft text-n1-tools shadow-n1-sm'
                : 'border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:bg-n1-surface-raised'
            }`}
          >
            All Tools ({TOOLS.length})
          </button>

          {TOOL_CATEGORIES.map(cat => {
            const count = TOOLS.filter(t => t.category === cat.id).length;
            const active = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? 'border-n1-tools-border bg-n1-tools-soft text-n1-tools shadow-n1-sm'
                    : 'border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:bg-n1-surface-raised'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}

          <button
            onClick={() => setActiveCategory('favorites')}
            className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
              activeCategory === 'favorites'
                ? 'border-n1-warning-border bg-n1-warning-soft text-n1-warning-text shadow-n1-sm'
                : 'border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:bg-n1-surface-raised'
            }`}
          >
            <svg className="w-3.5 h-3.5 text-n1-warning-text" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
            <span>Favorites ({favorites.length})</span>
          </button>

          {recentlyUsed.length > 0 && (
            <button
              onClick={() => setActiveCategory('recent')}
              className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                activeCategory === 'recent'
                  ? 'border-n1-board-border bg-n1-board-soft text-n1-board shadow-n1-sm'
                  : 'border-n1-border-subtle bg-n1-surface text-n1-text-secondary hover:bg-n1-surface-raised'
              }`}
            >
              <svg className="w-3.5 h-3.5 text-n1-board" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Recent ({recentlyUsed.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Tools Grid ── */}
      {filteredTools.length === 0 ? (
        <div className="p-16 text-center rounded-panel border border-n1-border-subtle bg-n1-surface max-w-md mx-auto">
          <div className="w-12 h-12 rounded-xl bg-n1-tools-soft text-n1-tools border border-n1-tools-border flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-base font-semibold text-n1-text-primary">No tools found</h3>
          <p className="text-xs text-n1-text-secondary mt-1 mb-4">
            No matching tools for &ldquo;{searchQuery}&rdquo; in this category.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setActiveCategory('all');
            }}
            className="text-xs text-n1-accent-text hover:underline font-medium"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div
          data-testid="tools-catalog-list"
          data-view-mode={viewMode}
          className={
            viewMode === 'list'
              ? 'space-y-2.5'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5'
          }
        >
          {filteredTools.map(tool => (
            <ToolCard
              key={tool.slug}
              tool={tool}
              layoutMode={viewMode}
              isFavorite={favorites.includes(tool.slug)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      )}

      {/* ── Category Quick Browse Section ── */}
      <div className="mt-20 pt-10 border-t border-n1-border-subtle">
        <h2 className="text-xl font-bold text-n1-text-primary mb-6 text-center">
          Browse by Category
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {TOOL_CATEGORIES.map(cat => {
            const count = TOOLS.filter(t => t.category === cat.id).length;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  window.scrollTo({ top: 180, behavior: 'smooth' });
                }}
                className="p-5 rounded-panel border border-n1-border-subtle bg-n1-surface hover:border-n1-tools-border text-left transition-all group"
              >
                <h3 className="text-sm font-semibold text-n1-text-primary group-hover:text-n1-tools transition-colors">
                  {cat.name}
                </h3>
                <p className="text-xs text-n1-text-secondary mt-1.5 line-clamp-2">
                  {cat.description}
                </p>
                <div className="mt-3 text-[11px] font-mono text-n1-tools font-medium">
                  {count} tools available &rarr;
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {/* ── Planned Future Studios (Honest Roadmap Disclosure) ── */}
      <div className="mt-14 pt-8 border-t border-n1-border-subtle">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-lg font-bold text-n1-text-primary">
              N1 Dedicated Studios
            </h2>
            <p className="text-xs text-n1-text-secondary">
              Image Studio is live in Phase 08; PDF, Developer, and Audio/Video Studios remain planned for Phases 09–13.
            </p>
          </div>
          <span className="self-start sm:self-auto px-2.5 py-1 rounded-md bg-n1-surface border border-n1-border text-[11px] font-mono text-n1-text-muted">
            Studio Index
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PLANNED_STUDIOS.map(studio =>
            studio.href ? (
              <Link
                key={studio.name}
                href={studio.href}
                className="p-4 rounded-xl border border-n1-accent-border bg-n1-accent-soft/30 hover:border-n1-accent space-y-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-n1-accent-text">
                    {studio.phase}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-n1-success-soft border border-n1-success-border text-[10px] font-mono text-n1-success-text">
                    Live →
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-n1-text-primary">{studio.name}</h3>
                <p className="text-xs text-n1-text-secondary leading-relaxed">{studio.summary}</p>
              </Link>
            ) : (
              <div
                key={studio.name}
                className="p-4 rounded-xl border border-dashed border-n1-border bg-n1-surface-recessed/50 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-n1-text-muted">
                    {studio.phase}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-n1-surface border border-n1-border-subtle text-[10px] font-mono text-n1-text-muted">
                    Planned
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-n1-text-primary">{studio.name}</h3>
                <p className="text-xs text-n1-text-secondary leading-relaxed">{studio.summary}</p>
              </div>
            )
          )}
        </div>
      </div>
    </WorkspaceContainer>
  );
}

export default function ToolsCatalogPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-n1-bg" />}>
      <ToolsCatalogContent />
    </React.Suspense>
  );
}
