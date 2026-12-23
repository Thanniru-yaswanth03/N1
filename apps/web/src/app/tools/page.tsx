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
import { searchDestinations, STUDIO_DESTINATIONS } from '../../lib/search/task-search';

const VIEW_MODE_STORAGE_KEY = 'n1_tools_view_mode';

const DEDICATED_STUDIOS: Array<{
  routeTag: string;
  name: string;
  summary: string;
  keywords: string;
  href: string;
}> = [
  {
    routeTag: '/studio/image',
    name: 'Image Studio',
    summary: 'Crop, resize, filter, compress, redact, remove EXIF, find duplicates & build collages.',
    keywords: 'image photo crop resize compress watermark redact exif duplicate palette collage jpg png webp',
    href: '/studio/image',
  },
  {
    routeTag: '/studio/pdf',
    name: 'PDF Studio',
    summary: 'Merge, split, reorder, rotate, extract text, optimize, annotate & sign PDFs locally.',
    keywords: 'pdf merge split reorder rotate pages sign annotate extract text scrub metadata',
    href: '/studio/pdf',
  },
  {
    routeTag: '/studio/developer',
    name: 'Developer Studio',
    summary: 'Convert JSON/YAML/TOML/XML/CSV/TS, run SQLite queries, diff text, inspect JWTs & APIs.',
    keywords: 'developer json yaml toml xml csv typescript sql sqlite diff jwt log regex diagram api',
    href: '/studio/developer',
  },
  {
    routeTag: '/studio/file',
    name: 'File Studio',
    summary: 'Batch rename files, manage ZIP archives, analyze folders, find SHA-256 duplicates & encrypt with AES-256-GCM.',
    keywords: 'file batch rename zip archive folder duplicates sha-256 checksum aes encryption',
    href: '/studio/file',
  },
  {
    routeTag: '/studio/ocr',
    name: 'Local OCR Studio',
    summary: 'Extract text from images and scanned PDFs on your device (English, Hindi & Telugu OCR) with crop & searchable PDF export.',
    keywords: 'ocr extract text scan scanned pdf image to text english hindi telugu searchable pdf tesseract',
    href: '/studio/ocr',
  },
  {
    routeTag: '/studio/media',
    name: 'Audio & Video Studio',
    summary: 'Trim, adjust volume, convert MP3/WAV/MP4/WebM/GIF, capture audio/screen & export SRT/VTT subtitles.',
    keywords: 'audio video mp3 wav mp4 webm gif trim convert transcode compress subtitles srt vtt record',
    href: '/studio/media',
  },
  {
    routeTag: '/flow',
    name: 'N1 Flow Automation',
    summary: 'Connect local Image, PDF, Developer, File, OCR & Media steps into reusable workflows.',
    keywords: 'flow workflow automation pipeline batch steps',
    href: '/flow',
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

  const allMatchingCount = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return TOOLS.length;
    return searchDestinations(q, { includeKinds: ['tool'] }).length;
  }, [searchQuery]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim();

    if (q) {
      const toolHits = searchDestinations(q, { includeKinds: ['tool'] })
        .map(d => TOOLS.find(t => t.slug === d.slug))
        .filter((t): t is (typeof TOOLS)[number] => Boolean(t));

      return toolHits.filter(tool =>
        activeCategory === 'all'
          ? true
          : activeCategory === 'favorites'
          ? favorites.includes(tool.slug)
          : activeCategory === 'recent'
          ? recentlyUsed.includes(tool.slug)
          : tool.category === activeCategory
      );
    }

    let list = TOOLS.filter(tool =>
      activeCategory === 'all'
        ? true
        : activeCategory === 'favorites'
        ? favorites.includes(tool.slug)
        : activeCategory === 'recent'
        ? recentlyUsed.includes(tool.slug)
        : tool.category === activeCategory
    );

    if (activeCategory === 'recent') {
      list = [...list].sort(
        (a, b) => recentlyUsed.indexOf(a.slug) - recentlyUsed.indexOf(b.slug)
      );
    }

    return list;
  }, [searchQuery, activeCategory, favorites, recentlyUsed]);

  const filteredStudios = useMemo(() => {
    const q = searchQuery.trim();
    if (!q && (activeCategory === 'favorites' || activeCategory === 'recent')) {
      return [];
    }
    if (!q) {
      return DEDICATED_STUDIOS;
    }
    return searchDestinations(q, { includeKinds: ['studio'] }).map(s => ({
      routeTag: s.href,
      name: s.title,
      summary: s.description,
      keywords: s.keywords.join(' '),
      href: s.href,
    }));
  }, [searchQuery, activeCategory]);

  const hiddenByFilterCount =
    activeCategory !== 'all' && searchQuery.trim()
      ? Math.max(0, allMatchingCount - filteredTools.length)
      : 0;

  return (
    <WorkspaceContainer size="wide" className="py-4 sm:py-6">
      {/* ── Breadcrumbs ── */}
      <div className="mb-3">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Tools' }]} />
      </div>

      {/* ── Compact Search-First Header (All tools + layout toggle) ── */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PillarMotif pillar="tools" size="sm" />
          <h1 className="type-title font-bold tracking-tight text-n1-text-primary">
            All tools
          </h1>
          <span className="hidden sm:inline text-xs font-mono text-n1-text-muted">
            {TOOLS.length} utilities · {STUDIO_DESTINATIONS.filter(s => s.kind === 'studio').length - 2} studios
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/inspect"
            className="hidden md:inline-flex min-h-[38px] px-3 rounded-lg border border-n1-border bg-n1-surface-raised hover:border-n1-accent-border text-xs font-medium text-n1-text-primary items-center focus-ring"
          >
            Check a file
          </Link>
          <div
            role="group"
            aria-label="Tools layout mode"
            className="inline-flex items-center p-1 rounded-lg border border-n1-border bg-n1-surface-recessed"
          >
            <button
              type="button"
              onClick={() => handleSetViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`min-h-[34px] min-w-[44px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer focus-ring ${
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
              className={`min-h-[34px] min-w-[44px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer focus-ring ${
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

      {/* ── Search-First Input + Live Count Beside Search ── */}
      <div className="space-y-3 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-n1-text-muted">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              ref={searchInputRef}
              type="text"
              aria-label="Search browser tools and studios"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search tools & studios (e.g. JSON, OCR, AAE, PDF, EMI, QR)..."
            className="w-full pl-10 pr-20 py-2.5 min-h-[44px] rounded-xl border border-n1-border bg-n1-surface text-base sm:text-sm text-n1-text-primary shadow-n1-sm focus:outline-none focus:border-n1-accent focus:ring-2 focus:ring-n1-accent/20 transition-all placeholder-n1-text-muted"
          />
          <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center gap-1.5">
            {(searchQuery || activeCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory('all');
                }}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer focus-ring"
              >
                Clear
              </button>
            )}
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-n1-surface-raised border border-n1-border-subtle text-n1-text-muted pointer-events-none">
              /
            </kbd>
          </div>
          </div>

          <span
            data-testid="tools-result-count"
            className="min-h-[44px] inline-flex items-center text-xs font-mono px-3 rounded-xl bg-n1-surface border border-n1-border text-n1-text-secondary shrink-0"
          >
            Showing <strong className="text-n1-text-primary mx-1">{filteredTools.length}</strong> / {TOOLS.length} tools
          </span>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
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

      {/* ── Tools Grid / List ── */}
      {hiddenByFilterCount > 0 && (
        <div className="mb-3 px-3.5 py-2 rounded-xl border border-n1-accent-border bg-n1-accent-soft flex flex-wrap items-center justify-between gap-2 text-xs text-n1-text-primary">
          <span>
            {hiddenByFilterCount} more match{hiddenByFilterCount === 1 ? '' : 'es'} in other categories.
          </span>
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className="font-semibold text-n1-accent-text hover:underline"
          >
            Show results in all tools
          </button>
        </div>
      )}
      {filteredTools.length === 0 ? (
        <div className="p-8 text-center rounded-xl border border-n1-border-subtle bg-n1-surface max-w-lg mx-auto">
          <h3 className="text-sm font-semibold text-n1-text-primary">
            {filteredStudios.length > 0
              ? `No standalone utilities match "${searchQuery}"`
              : 'No tools found'}
          </h3>
          <p className="text-xs text-n1-text-secondary mt-1 mb-3">
            {filteredStudios.length > 0
              ? 'Check the matching Studio below, or reset your search filter.'
              : searchQuery
                ? `No tools or studios match "${searchQuery}". Try JSON, OCR, AAE, PDF, or QR.`
                : 'No tools match this filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveCategory('all');
            }}
            className="min-h-[38px] px-3 rounded-lg border border-n1-border bg-n1-surface-raised text-xs text-n1-accent-text hover:border-n1-accent font-semibold cursor-pointer focus-ring"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div
          data-testid="tools-catalog-list"
          data-view-mode={viewMode}
          className={
            viewMode === 'list'
              ? 'space-y-2'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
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

      {/* ── Dedicated N1 Studios (Separate from the 32 utilities) ── */}
      {filteredStudios.length > 0 && (
        <section aria-labelledby="tools-studios-heading" className="mt-10 pt-8 border-t border-n1-border-subtle">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 id="tools-studios-heading" className="text-lg font-bold text-n1-text-primary">
                Studios &amp; Workflows
              </h2>
              <p className="text-xs text-n1-text-secondary">
                Multi-step editors running locally on your device — tracked separately from the {TOOLS.length} utilities above.
              </p>
            </div>
            <span className="self-start sm:self-auto px-2.5 py-1 rounded-md bg-n1-surface border border-n1-border text-[11px] font-mono text-n1-text-muted">
              {filteredStudios.length} {filteredStudios.length === 1 ? 'Studio' : 'of 6 Studios + Flow'}
            </span>
          </div>

          <div className="rounded-xl border border-n1-border bg-n1-surface divide-y divide-n1-border-subtle">
            {filteredStudios.map(studio => (
              <Link
                key={studio.name}
                href={studio.href}
                className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-n1-surface-raised transition-colors group focus-ring first:rounded-t-xl last:rounded-b-xl"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-n1-text-primary group-hover:text-n1-accent-text">
                      {studio.name}
                    </h3>
                    <span className="text-[11px] font-mono text-n1-text-muted">{studio.routeTag}</span>
                  </div>
                  <p className="text-xs text-n1-text-secondary">{studio.summary}</p>
                </div>
                <span className="text-xs font-semibold text-n1-accent-text shrink-0">Open →</span>
              </Link>
            ))}
          </div>
        </section>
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
