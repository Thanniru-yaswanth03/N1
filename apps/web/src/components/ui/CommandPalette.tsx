'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { TOOLS } from '../../lib/tools-data';
import { cn } from '../../lib/utils';

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Pillar' | 'Tool' | 'Action' | 'Page';
  href: string;
  keywords?: string[];
}

const STATIC_COMMANDS: CommandItem[] = [
  {
    id: 'drop',
    title: 'Create Drop',
    subtitle: 'Share files or confidential text with self-destruct timers',
    category: 'Pillar',
    href: '/drop',
    keywords: ['upload', 'share', 'file', 'secret', 'send', 'burn'],
  },
  {
    id: 'board',
    title: 'Study Board',
    subtitle: 'Real-time collaborative whiteboard with zero account login',
    category: 'Pillar',
    href: '/board',
    keywords: ['whiteboard', 'canvas', 'draw', 'sketch', 'collaborate', 'realtime'],
  },
  {
    id: 'duel',
    title: 'Quably Duel',
    subtitle: 'Compete in head-to-head live quiz duels with instant peer matching',
    category: 'Pillar',
    href: '/duel',
    keywords: ['quiz', 'game', 'battle', 'trivia', 'peer', 'competitive'],
  },
  {
    id: 'tools',
    title: 'All Developer Tools',
    subtitle: `Browse ${TOOLS.length} instant client-side utilities running in your browser`,
    category: 'Pillar',
    href: '/tools',
    keywords: ['utilities', 'toolbox', 'developer', 'browser', 'offline'],
  },
  {
    id: 'design-system',
    title: 'Design System',
    subtitle: 'Inspect tokens, typography, light/dark themes, and shared components',
    category: 'Page',
    href: '/design-system',
    keywords: ['tokens', 'theme', 'ui', 'components', 'colors'],
  },
  {
    id: 'privacy',
    title: 'Privacy Center',
    subtitle: 'Read our zero-retention, anonymous architecture architecture',
    category: 'Page',
    href: '/privacy',
    keywords: ['security', 'terms', 'data', 'policy', 'anonymous'],
  },
  {
    id: 'help',
    title: 'Help & Guide',
    subtitle: 'Quick documentation on Drops, Boards, Duels, and Browser Tools',
    category: 'Page',
    href: '/help',
    keywords: ['docs', 'faq', 'guide', 'support', 'help', 'tutorial'],
  },
];

function CategoryGlyph({ category }: { category: CommandItem['category'] }) {
  if (category === 'Action') {
    return (
      <svg className="w-4 h-4 text-n1-accent-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    );
  }
  if (category === 'Tool') {
    return (
      <svg className="w-4 h-4 text-n1-tools shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    );
  }
  if (category === 'Page') {
    return (
      <svg className="w-4 h-4 text-n1-board shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 text-n1-drop shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  );
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      const favs = localStorage.getItem('n1_client_tools_favs_v1');
      if (favs) setFavoriteSlugs(JSON.parse(favs));
      const recents = localStorage.getItem('n1_client_tools_recent_v1');
      if (recents) setRecentSlugs(JSON.parse(recents));
    } catch {
      // Ignored in strict storage mode
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen(prev => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };

    const handleCustomOpen = () => setIsOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('n1:open-command-palette', handleCustomOpen);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('n1:open-command-palette', handleCustomOpen);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setSelectedIndex(0);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      window.clearTimeout(focusTimer);
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  const toolCommands = useMemo<CommandItem[]>(() => {
    return TOOLS.map(t => ({
      id: `tool-${t.slug}`,
      title: t.title,
      subtitle: t.shortDescription,
      category: 'Tool',
      href: `/tools/${t.slug}`,
      keywords: t.tags,
    }));
  }, []);

  const filteredItems = useMemo<CommandItem[]>(() => {
    const cleanQuery = query.trim().toLowerCase();
    const isDropCode = /^[a-zA-Z0-9]{6}$/.test(cleanQuery);
    const dropCodeItem: CommandItem[] = isDropCode
      ? [
          {
            id: `drop-code-${cleanQuery}`,
            title: `Open Drop: ${cleanQuery.toUpperCase()}`,
            subtitle: `Jump directly to drop recipient page /d/${cleanQuery.toUpperCase()}`,
            category: 'Action',
            href: `/d/${cleanQuery.toUpperCase()}`,
          },
        ]
      : [];

    if (!cleanQuery) {
      const favorites = toolCommands.filter(t => favoriteSlugs.includes(t.id.replace('tool-', '')));
      return [...STATIC_COMMANDS, ...favorites.slice(0, 4)];
    }

    const matches = [...STATIC_COMMANDS, ...toolCommands].filter(item => {
      const matchTitle = item.title.toLowerCase().includes(cleanQuery);
      const matchSubtitle = item.subtitle.toLowerCase().includes(cleanQuery);
      const matchKeywords = item.keywords?.some(k => k.toLowerCase().includes(cleanQuery));
      return matchTitle || matchSubtitle || matchKeywords;
    });

    return [...dropCodeItem, ...matches];
  }, [query, toolCommands, favoriteSlugs]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredItems.length]);

  const handleSelect = (item: CommandItem) => {
    setIsOpen(false);
    if (item.category === 'Tool') {
      try {
        const slug = item.href.replace('/tools/', '');
        const updated = [slug, ...recentSlugs.filter(s => s !== slug)].slice(0, 10);
        localStorage.setItem('n1_client_tools_recent_v1', JSON.stringify(updated));
      } catch {
        // Ignored
      }
    }
    router.push(item.href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % Math.max(1, filteredItems.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = filteredItems[selectedIndex];
      if (item) handleSelect(item);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-modal flex items-start justify-center pt-14 sm:pt-24 px-4 bg-[var(--n1-backdrop)] backdrop-blur-xs animate-fade-in"
      onClick={() => setIsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
    >
      <div
        className="w-full max-w-2xl rounded-xl bg-n1-surface-raised border border-n1-border shadow-lg overflow-hidden flex flex-col max-h-[82dvh] animate-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3 border-b border-n1-border-subtle bg-n1-surface">
          <svg
            className="w-5 h-5 text-n1-text-muted mr-3 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            aria-label="Search commands, tools, or 6-character Drop code"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search tools, pillars, pages, or enter a 6-character Drop code..."
            className="w-full bg-transparent text-sm sm:text-base text-n1-text-primary placeholder:text-n1-text-muted focus:outline-none"
            autoComplete="off"
            spellCheck="false"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-n1-text-secondary hover:text-n1-text-primary px-2 py-1 rounded focus-ring cursor-pointer"
            >
              Clear
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[10px] font-mono text-n1-text-muted bg-n1-surface-recessed border border-n1-border rounded ml-2 shrink-0">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div role="listbox" aria-label="Command palette results" className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-n1-text-secondary">No matching results found</p>
              <p className="text-xs text-n1-text-muted mt-1">
                Try searching for &quot;drop&quot;, &quot;json&quot;, &quot;board&quot;, &quot;qr&quot;, or enter a 6-character code.
              </p>
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={cn(
                    'w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors focus-ring',
                    isSelected
                      ? 'bg-n1-accent-soft text-n1-text-primary border border-n1-accent-border'
                      : 'hover:bg-n1-surface text-n1-text-secondary border border-transparent'
                  )}
                >
                  <div className="w-8 h-8 rounded-md bg-n1-surface-recessed border border-n1-border-subtle flex items-center justify-center shrink-0">
                    <CategoryGlyph category={item.category} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate text-n1-text-primary">
                        {item.title}
                      </span>
                      <span className="type-meta text-[10px] px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted shrink-0">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-xs text-n1-text-muted truncate mt-0.5">{item.subtitle}</p>
                  </div>
                  {isSelected && (
                    <kbd className="hidden sm:inline-flex items-center text-[10px] font-mono text-n1-accent-text shrink-0">
                      ↵ Open
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 bg-n1-surface-recessed border-t border-n1-border-subtle flex items-center justify-between text-[11px] text-n1-text-muted">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">↑</kbd>{' '}
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">↓</kbd> navigate
            </span>
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">↵</kbd> select
            </span>
          </div>
          <span className="font-mono text-[10px] text-n1-success-text flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-n1-success" aria-hidden="true" />
            100% Client-Side Privacy
          </span>
        </div>
      </div>
    </div>
  );
}
