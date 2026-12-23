'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { TOOLS } from '../../lib/tools-data';
import {
  toggleFavoriteTool,
  useActivityPreferences,
} from '../../lib/preferences/activity-store';
import { searchDestinations } from '../../lib/search/task-search';
import { getGlyphForHrefOrSlug, TkIcon } from '../../components/toolkit/ToolkitIcons';

type DirectoryCategory =
  | 'all'
  | 'image'
  | 'text'
  | 'developer'
  | 'calculator'
  | 'studios'
  | 'favorites';

interface DirectoryEntry {
  key: string;
  starId: string;
  title: string;
  description: string;
  href: string;
  glyph: string;
  category: Exclude<DirectoryCategory, 'all' | 'favorites'>;
  kind: 'tool' | 'studio';
}

const STUDIO_ENTRIES: DirectoryEntry[] = [
  {
    key: 'studio-image',
    starId: '/studio/image',
    title: 'Image Studio',
    description: 'Crop, resize, adjust, compress, redact and export images.',
    href: '/studio/image',
    glyph: 'Aperture',
    category: 'studios',
    kind: 'studio',
  },
  {
    key: 'studio-pdf',
    starId: '/studio/pdf',
    title: 'PDF Studio',
    description: 'Merge, split, reorder, rotate, annotate and sign PDFs.',
    href: '/studio/pdf',
    glyph: 'FileText',
    category: 'studios',
    kind: 'studio',
  },
  {
    key: 'studio-ocr',
    starId: '/studio/ocr',
    title: 'Copy text from a photo',
    description: 'Recognize text in images and scanned PDFs (English, Hindi & Telugu).',
    href: '/studio/ocr',
    glyph: 'ScanText',
    category: 'studios',
    kind: 'studio',
  },
  {
    key: 'studio-media',
    starId: '/studio/media',
    title: 'Media Studio',
    description: 'Trim audio or video, record screen and export clips or subtitles.',
    href: '/studio/media',
    glyph: 'AudioLines',
    category: 'studios',
    kind: 'studio',
  },
  {
    key: 'studio-developer',
    starId: '/studio/developer',
    title: 'Developer Studio',
    description: 'Convert structured data, run SQLite queries, diff text and inspect APIs.',
    href: '/studio/developer',
    glyph: 'CodeXml',
    category: 'studios',
    kind: 'studio',
  },
  {
    key: 'studio-file',
    starId: '/studio/file',
    title: 'File Studio',
    description: 'Batch rename files, manage ZIP archives, spot duplicates and encrypt.',
    href: '/studio/file',
    glyph: 'FolderOpen',
    category: 'studios',
    kind: 'studio',
  },
];

const FLOW_ENTRY: DirectoryEntry = {
  key: 'studio-flow',
  starId: '/flow',
  title: 'N1 Flow',
  description: 'Connect local Image, PDF, Developer, File, OCR and Media steps.',
  href: '/flow',
  glyph: 'Workflow',
  category: 'studios',
  kind: 'studio',
};

const TOOL_ENTRIES: DirectoryEntry[] = TOOLS.map(t => ({
  key: `tool-${t.slug}`,
  starId: t.slug,
  title: t.slug === 'jpg-to-pdf' ? 'Photos to PDF' : t.title,
  description: t.shortDescription,
  href: `/tools/${t.slug}`,
  glyph: getGlyphForHrefOrSlug(t.slug),
  category: t.category,
  kind: 'tool',
}));

const CATEGORY_RAIL: Array<{
  id: DirectoryCategory;
  label: string;
  glyph: string;
}> = [
  { id: 'all', label: 'All tools', glyph: 'LayoutGrid' },
  { id: 'image', label: 'Photos & PDF', glyph: 'Image' },
  { id: 'text', label: 'Text', glyph: 'Type' },
  { id: 'developer', label: 'Developer', glyph: 'CodeXml' },
  { id: 'calculator', label: 'Calculators', glyph: 'Calculator' },
  { id: 'studios', label: 'Studios', glyph: 'Layers' },
  { id: 'favorites', label: 'Favorites', glyph: 'Star' },
];

function resolveCategoryFromParams(
  viewParam: string | null,
  categoryParam: string | null
): DirectoryCategory {
  if (viewParam === 'studios' || categoryParam === 'studios') return 'studios';
  if (categoryParam === 'image' || categoryParam === 'text' || categoryParam === 'developer' || categoryParam === 'calculator' || categoryParam === 'favorites') {
    return categoryParam;
  }
  return 'all';
}

function ToolsCatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { favorites } = useActivityPreferences();

  const [category, setCategory] = useState<DirectoryCategory>(() =>
    resolveCategoryFromParams(searchParams?.get('view'), searchParams?.get('category'))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync URL query params (?view=studios / ?category=...)
  useEffect(() => {
    const next = resolveCategoryFromParams(searchParams?.get('view'), searchParams?.get('category'));
    setCategory(next);
  }, [searchParams]);

  // '/' focuses search, Cmd/Ctrl+K also focuses search nicely inside directory
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !isTyping && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isStudiosView = category === 'studios';

  const allLookupMap = useMemo(() => {
    const map = new Map<string, DirectoryEntry>();
    for (const item of [...TOOL_ENTRIES, ...STUDIO_ENTRIES, FLOW_ENTRY]) {
      map.set(item.href, item);
      map.set(item.starId, item);
    }
    return map;
  }, []);

  const rankedAll = useMemo<DirectoryEntry[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [...TOOL_ENTRIES, ...STUDIO_ENTRIES, FLOW_ENTRY];

    const hits = searchDestinations(q);
    const seen = new Set<string>();
    const results: DirectoryEntry[] = [];
    for (const h of hits) {
      const base = allLookupMap.get(h.href) || (h.slug ? allLookupMap.get(h.slug) : undefined);
      if (base && !seen.has(base.key)) {
        seen.add(base.key);
        results.push(base);
      } else if (!base && h.kind === 'studio' && h.href.includes('?mode=')) {
        if (!seen.has(h.href)) {
          seen.add(h.href);
          results.push({
            key: h.id,
            starId: h.href,
            title: h.title,
            description: h.description,
            href: h.href,
            glyph: getGlyphForHrefOrSlug(h.href),
            category: 'studios',
            kind: 'studio',
          });
        }
      }
    }
    return results;
  }, [searchQuery, allLookupMap]);

  const rows = useMemo<DirectoryEntry[]>(() => {
    const q = searchQuery.trim();

    if (category === 'favorites') {
      const favEntries = favorites
        .map(id => allLookupMap.get(id))
        .filter((item): item is DirectoryEntry => Boolean(item));
      if (!q) return favEntries;
      const hitKeys = new Set(rankedAll.map(r => r.key));
      return favEntries.filter(f => hitKeys.has(f.key));
    }

    if (!q) {
      if (category === 'all') return TOOL_ENTRIES;
      if (category === 'studios') return STUDIO_ENTRIES;
      return TOOL_ENTRIES.filter(t => t.category === category);
    }

    if (category === 'all') return rankedAll;
    if (category === 'studios') return rankedAll.filter(r => r.kind === 'studio');
    return rankedAll.filter(r => r.category === category);
  }, [category, searchQuery, favorites, allLookupMap, rankedAll]);

  const hasMatchesElsewhere =
    searchQuery.trim().length > 0 && category !== 'all' && rankedAll.length > 0 && rows.length === 0;

  const isFiltered = searchQuery.trim().length > 0 || (category !== 'all' && category !== 'studios');

  const handleCategoryClick = (next: DirectoryCategory) => {
    setCategory(next);
    if (next === 'studios') {
      router.replace('/tools?view=studios', { scroll: false });
    } else if (next === 'all') {
      router.replace('/tools', { scroll: false });
    } else {
      router.replace(`/tools?category=${next}`, { scroll: false });
    }
  };

  const handleReset = (keepQuery = false) => {
    if (!keepQuery) setSearchQuery('');
    setCategory('all');
    router.replace('/tools', { scroll: false });
  };

  const countLabel = (() => {
    const n = rows.length;
    if (searchQuery.trim() || category === 'favorites') {
      return `${n} result${n === 1 ? '' : 's'}`;
    }
    if (category === 'studios') {
      return `${n} studio${n === 1 ? '' : 's'}`;
    }
    return `${n} tool${n === 1 ? '' : 's'}`;
  })();

  return (
    <div className="n1-tk-boundary pt-[clamp(2.7rem,5vw,5rem)] pb-20">
      {/* ── Directory Header ── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-10">
        <div>
          <p className="n1-tk-eyebrow">
            <span className="n1-tk-speed" aria-hidden="true" />
            <span>{isStudiosView ? '6 studios' : `${TOOLS.length} tools`}</span>
          </p>
          <h1 className="n1-tk-dir-h1">
            {isStudiosView ? 'Studios' : 'All tools'}
            <span style={{ color: 'var(--tk-mark)' }}>.</span>
          </h1>
        </div>

        <div className="n1-tk-dirsearch">
          <TkIcon name="Search" size={20} />
          <input
            ref={searchInputRef}
            id="tools-filter-input"
            type="search"
            autoComplete="off"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && rows[0]) {
                router.push(rows[0].href);
              }
            }}
            placeholder={isStudiosView ? 'Find a studio' : 'Search tools and studios'}
            aria-label="Search the directory"
          />
        </div>
      </div>

      {/* ── Category Sidebar + Compact Directory Rows ── */}
      <div className="n1-tk-dir-grid">
        <nav aria-label="Tool category" className="flex flex-row flex-wrap md:flex-col gap-1">
          {CATEGORY_RAIL.map(cat => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleCategoryClick(cat.id)}
                className="n1-tk-cat-btn"
              >
                <span className="hidden md:inline-flex">
                  <TkIcon name={cat.glyph} size={19} />
                </span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-4 min-h-[44px] mb-2 font-mono text-[0.875rem]" style={{ color: 'var(--tk-muted)' }}>
            <span data-testid="tools-result-count" aria-live="polite">
              {countLabel}
            </span>
            {isFiltered && (
              <button
                type="button"
                onClick={() => handleReset(false)}
                className="n1-tk-plain-link !font-sans"
              >
                Clear filters
              </button>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="py-8" style={{ borderTop: '1px solid var(--tk-rule)' }}>
              <h2 className="n1-tk-h2">
                {category === 'favorites' && !searchQuery.trim()
                  ? 'No favorites yet'
                  : 'No matches here'}
              </h2>
              <p className="text-[0.94rem] my-3" style={{ color: 'var(--tk-muted)' }}>
                {category === 'favorites' && !searchQuery.trim()
                  ? 'Use the star next to a tool to keep it on your homepage.'
                  : hasMatchesElsewhere
                    ? 'There are matches in other categories.'
                    : 'Try a tool name or a shorter phrase.'}
              </p>
              <button
                type="button"
                onClick={() => handleReset(hasMatchesElsewhere)}
                className="n1-tk-secondary-btn"
              >
                {hasMatchesElsewhere ? 'Show results in all tools' : 'Browse all tools'}
              </button>
            </div>
          ) : (
            <div data-testid="tools-catalog-list">
              {rows.map(entry => {
                const isFav = favorites.includes(entry.starId);
                return (
                  <div key={entry.key} className="n1-tk-row">
                    <Link href={entry.href} className="n1-tk-row-link">
                      <TkIcon name={entry.glyph} size={24} />
                      <span className="min-w-0">
                        <strong
                          className="block text-[1.06rem] font-semibold tracking-[-0.029em] transition-colors"
                          style={{ color: 'var(--tk-ink)' }}
                        >
                          {entry.title}
                        </strong>
                        <small
                          className="block mt-0.5 text-[0.94rem] leading-[1.45]"
                          style={{ color: 'var(--tk-muted)' }}
                        >
                          {entry.description}
                        </small>
                      </span>
                      <span className="hidden md:inline-flex ml-auto opacity-70" aria-hidden="true">
                        <TkIcon name="ExternalLink" size={17} />
                      </span>
                    </Link>

                    <button
                      type="button"
                      aria-label={`Favorite ${entry.title}`}
                      aria-pressed={isFav}
                      onClick={() => toggleFavoriteTool(entry.starId)}
                      className="n1-tk-icon-btn n1-tk-fav-btn shrink-0"
                    >
                      <TkIcon name="Star" size={19} />
                    </button>
                  </div>
                );
              })}

              {/* Keep Flow discoverable below the 6 studios list */}
              {isStudiosView && !searchQuery.trim() && (
                <div className="n1-tk-row">
                  <Link href={FLOW_ENTRY.href} className="n1-tk-row-link">
                    <TkIcon name={FLOW_ENTRY.glyph} size={24} />
                    <span className="min-w-0">
                      <strong
                        className="block text-[1.06rem] font-semibold tracking-[-0.029em] transition-colors"
                        style={{ color: 'var(--tk-ink)' }}
                      >
                        {FLOW_ENTRY.title}
                      </strong>
                      <small
                        className="block mt-0.5 text-[0.94rem] leading-[1.45]"
                        style={{ color: 'var(--tk-muted)' }}
                      >
                        {FLOW_ENTRY.description}
                      </small>
                    </span>
                    <span className="hidden md:inline-flex ml-auto opacity-70" aria-hidden="true">
                      <TkIcon name="ExternalLink" size={17} />
                    </span>
                  </Link>

                  <button
                    type="button"
                    aria-label={`Favorite ${FLOW_ENTRY.title}`}
                    aria-pressed={favorites.includes(FLOW_ENTRY.starId)}
                    onClick={() => toggleFavoriteTool(FLOW_ENTRY.starId)}
                    className="n1-tk-icon-btn n1-tk-fav-btn shrink-0"
                  >
                    <TkIcon name="Star" size={19} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ToolsCatalogPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen" style={{ backgroundColor: 'var(--tk-bg, #0e0f10)' }} />}>
      <ToolsCatalogContent />
    </React.Suspense>
  );
}
