'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { TOOLS } from '../lib/tools-data';
import {
  getHomeDirectShortcuts,
  searchDestinations,
  STUDIO_DESTINATIONS,
  type SearchableDestination,
} from '../lib/search/task-search';
import { useActivityPreferences } from '../lib/preferences/activity-store';
import { useCommandShortcutLabel } from '../hooks/useCommandShortcutLabel';
import { MetallicPrism } from '../components/toolkit/MetallicPrism';
import { getGlyphForHrefOrSlug, TkIcon } from '../components/toolkit/ToolkitIcons';

const SampleWorkflowDemo = dynamic(
  () => import('../components/portal/SampleWorkflowDemo').then(m => m.SampleWorkflowDemo),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-[320px] rounded-xl animate-pulse"
        style={{
          backgroundColor: 'var(--tk-layer)',
          border: '1px solid var(--tk-rule)',
        }}
      />
    ),
  }
);

const QUICK_DISPLAY_LABELS = [
  'Compress photo',
  'Photos to PDF',
  'Merge PDFs',
  'Copy text',
  'Resize photo',
  'Make QR code',
];

const DEFAULT_SHORTCUTS: Array<{ label: string; href: string; glyph: string }> = [
  { label: 'Check a file', href: '/inspect', glyph: 'ScanSearch' },
  { label: 'Pair devices', href: '/pair', glyph: 'ScanLine' },
  { label: 'Flow', href: '/flow', glyph: 'Workflow' },
];

export default function HomePage() {
  const router = useRouter();
  const { favorites, recentTools } = useActivityPreferences();
  const { isMac } = useCommandShortcutLabel();

  const [taskQuery, setTaskQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [quickCode, setQuickCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);

  const finderRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const directShortcuts = useMemo(() => getHomeDirectShortcuts(), []);
  const suggestions = useMemo<SearchableDestination[]>(() => {
    const q = taskQuery.trim();
    if (!q) return [];
    return searchDestinations(q).slice(0, 5);
  }, [taskQuery]);

  const showMatches = dropdownOpen && taskQuery.trim().length > 0;

  // Build real "Your shortcuts" from favorites + recent tools + defaults (up to 6)
  const personalShortcuts = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ label: string; href: string; glyph: string }> = [];

    const pushItem = (label: string, href: string, glyph: string) => {
      if (seen.has(href) || list.length >= 6) return;
      seen.add(href);
      list.push({ label, href, glyph });
    };

    for (const slug of favorites) {
      const tool = TOOLS.find(t => t.slug === slug);
      if (tool) {
        pushItem(tool.title, `/tools/${tool.slug}`, getGlyphForHrefOrSlug(tool.slug));
        continue;
      }
      const st = STUDIO_DESTINATIONS.find(s => s.id === slug || s.href === slug);
      if (st) {
        pushItem(st.title, st.href, getGlyphForHrefOrSlug(st.href));
      }
    }

    for (const slug of recentTools) {
      const tool = TOOLS.find(t => t.slug === slug);
      if (tool) {
        pushItem(tool.title, `/tools/${tool.slug}`, getGlyphForHrefOrSlug(tool.slug));
      }
    }

    for (const def of DEFAULT_SHORTCUTS) {
      pushItem(def.label, def.href, def.glyph);
    }

    return list;
  }, [favorites, recentTools]);

  // Close search suggestions on outside click or Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (finderRef.current && !finderRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showMatches) {
        e.preventDefault();
        setDropdownOpen(false);
        searchInputRef.current?.blur();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showMatches]);

  useEffect(() => {
    setSelectedIndex(suggestions.length > 0 ? 0 : -1);
  }, [suggestions.length]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!showMatches) {
      setDropdownOpen(true);
      return;
    }
    if (suggestions.length === 0) return;
    setSelectedIndex(prev => {
      const next = prev + (e.key === 'ArrowDown' ? 1 : -1);
      return (next + suggestions.length) % suggestions.length;
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedIndex >= 0 ? suggestions[selectedIndex] : suggestions[0];
    if (target) {
      setDropdownOpen(false);
      router.push(target.href);
    } else {
      searchInputRef.current?.focus();
    }
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickCode.toUpperCase().trim();
    if (!clean) {
      setCodeError('Enter a 6-character Drop code');
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      setCodeError('Code must be 6 letters or numbers (e.g. 7K2M9X)');
      return;
    }
    router.push(`/d/${clean}`);
  };

  return (
    <div className="n1-tk-boundary pb-16">
      {/* ── Hero: Typography + Search + Interactive Metallic Prism ── */}
      <section className="n1-tk-hero">
        <div className="n1-tk-lead">
          <p className="n1-tk-eyebrow">
            <span className="n1-tk-speed" aria-hidden="true" />
            <span>{TOOLS.length} tools</span>
            <span style={{ color: 'var(--tk-sub)' }}>/</span>
            <span>6 studios</span>
          </p>
          <h1 className="n1-tk-h1">
            What do you
            <br />
            want to do<span style={{ color: 'var(--tk-mark)' }}>?</span>
          </h1>
        </div>

        <MetallicPrism />

        <div ref={finderRef} className="n1-tk-finder">
          <p className="n1-tk-summary">
            Edit photos, work with PDFs or share files. No account needed.
          </p>

          <form
            id="hero-task-search-form"
            role="search"
            onSubmit={handleSearchSubmit}
            className="n1-tk-lookup"
          >
            <label htmlFor="home-task-search" className="sr-only">
              Search N1 tools, studios and actions
            </label>
            <span className="flex items-center shrink-0" aria-hidden="true">
              <TkIcon name="Search" size={23} />
            </span>
            <input
              ref={searchInputRef}
              id="home-task-search"
              type="search"
              autoComplete="off"
              value={taskQuery}
              onFocus={() => setDropdownOpen(true)}
              onClick={() => setDropdownOpen(true)}
              onChange={e => {
                setTaskQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search tools or describe a task"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showMatches}
              aria-controls="home-search-matches"
              aria-activedescendant={
                showMatches && selectedIndex >= 0 ? `home-res-${selectedIndex}` : undefined
              }
            />
            {taskQuery.trim().length > 0 && suggestions.length > 0 ? (
              <button
                type="submit"
                className="n1-tk-primary-btn !min-h-[42px] !px-4 -mr-2"
              >
                Open
              </button>
            ) : (
              <span className="hidden min-[901px]:flex items-center gap-1 shrink-0" aria-hidden="true">
                <kbd className="n1-tk-kbd">{isMac ? '⌘' : 'Ctrl'}</kbd>
                <kbd className="n1-tk-kbd">K</kbd>
              </span>
            )}
          </form>

          {showMatches && (
            <div
              id="home-search-matches"
              role="listbox"
              aria-label="Search suggestions"
              className="absolute left-0 right-0 sm:right-2.5 top-[calc(100%+10px)] rounded-xl p-[7px] shadow-2xl z-30"
              style={{
                backgroundColor: 'var(--tk-layer)',
                border: '1px solid var(--tk-line)',
              }}
            >
              {suggestions.length === 0 ? (
                <p className="p-4 text-[0.94rem] m-0" style={{ color: 'var(--tk-muted)' }}>
                  No match. Try &ldquo;compress photo&rdquo; or &ldquo;merge PDF&rdquo;.
                </p>
              ) : (
                suggestions.map((item, idx) => (
                  <Link
                    key={item.id}
                    id={`home-res-${idx}`}
                    href={item.href}
                    role="option"
                    aria-selected={idx === selectedIndex}
                    onPointerMove={() => setSelectedIndex(idx)}
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center gap-3.5 px-3.5 py-3.5 rounded-[7px] text-[0.97rem] leading-[1.35] transition-colors"
                    style={{
                      backgroundColor: idx === selectedIndex ? 'var(--tk-raised)' : 'transparent',
                      color: 'var(--tk-ink)',
                    }}
                  >
                    <span style={{ color: 'var(--tk-mark)' }}>
                      <TkIcon name={getGlyphForHrefOrSlug(item.href)} size={19} />
                    </span>
                    <span className="truncate font-medium">{item.title}</span>
                    <em
                      className="hidden sm:inline ml-auto not-italic text-[0.83rem] capitalize shrink-0"
                      style={{ color: 'var(--tk-sub)' }}
                    >
                      {item.kind === 'studio' ? 'Studio' : item.category}
                    </em>
                  </Link>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Quick Tools (6 Hairline-Divided Shortcuts) ── */}
      <section aria-labelledby="quick-tools-heading">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="quick-tools-heading" className="n1-tk-h2">
            Quick tools
          </h2>
          <Link href="/tools" className="n1-tk-plain-link">
            <TkIcon name="LayoutGrid" size={18} />
            <span>All tools</span>
          </Link>
        </div>

        <div className="n1-tk-quick">
          {directShortcuts.map((shortcut, i) => (
            <Link
              key={shortcut.href}
              href={shortcut.href}
              aria-label={shortcut.label}
            >
              <TkIcon
                name={getGlyphForHrefOrSlug(shortcut.href)}
                size={33}
                strokeWidth={1.45}
              />
              <span>{QUICK_DISPLAY_LABELS[i] || shortcut.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Your Shortcuts (Favorites / Recent / Defaults) ── */}
      <section aria-labelledby="shortcuts-heading" className="mt-14">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="shortcuts-heading" className="n1-tk-h2">
            Your shortcuts
          </h2>
          <Link href="/tools" className="n1-tk-plain-link">
            <TkIcon name="Star" size={18} />
            <span>Choose favorites</span>
          </Link>
        </div>

        <div className="n1-tk-shortcuts">
          {personalShortcuts.map(item => (
            <Link key={item.href} href={item.href}>
              <TkIcon name={item.glyph} size={20} />
              <span className="truncate">{item.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Quiet Below-the-Fold Actions: Drop Code & Interactive Sample Workflow ── */}
      <section
        aria-label="More actions"
        className="mt-14 pt-8"
        style={{ borderTop: '1px solid var(--tk-rule)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <form
            onSubmit={handleQuickLookup}
            className="flex flex-col sm:flex-row sm:items-center gap-2.5 max-w-lg w-full"
          >
            <label
              htmlFor="homepage-drop-code-input"
              className="text-[0.9rem] font-medium shrink-0"
              style={{ color: 'var(--tk-muted)' }}
            >
              Have a Drop code?
            </label>
            <input
              id="homepage-drop-code-input"
              name="dropCode"
              type="text"
              placeholder="7K2M9X"
              maxLength={6}
              autoComplete="off"
              spellCheck="false"
              value={quickCode}
              onChange={e => {
                setQuickCode(e.target.value.toUpperCase());
                if (codeError) setCodeError(null);
              }}
              aria-label="Enter 6-character Drop Code"
              className="min-h-[44px] w-full sm:w-[148px] px-3.5 rounded-lg font-mono text-sm font-bold tracking-[0.18em] uppercase text-center sm:text-left outline-none"
              style={{
                backgroundColor: 'var(--tk-layer)',
                border: '1px solid var(--tk-line)',
                color: 'var(--tk-ink)',
              }}
            />
            <button type="submit" className="n1-tk-secondary-btn !min-h-[44px]">
              Open Drop
            </button>
          </form>

          <button
            type="button"
            id="try-sample-workflow-toggle"
            aria-expanded={demoOpen}
            onClick={() => setDemoOpen(v => !v)}
            className="n1-tk-plain-link self-start lg:self-auto"
          >
            <TkIcon name="Zap" size={18} />
            <span>{demoOpen ? 'Hide sample workflow' : 'Try a sample workflow'}</span>
          </button>
        </div>

        {codeError && (
          <p role="alert" className="text-xs mt-2 font-medium" style={{ color: 'var(--tk-warn)' }}>
            {codeError}
          </p>
        )}

        {demoOpen && (
          <div id="sample-workflow" className="mt-6">
            <SampleWorkflowDemo />
          </div>
        )}
      </section>
    </div>
  );
}
