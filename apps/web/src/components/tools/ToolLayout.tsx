'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ToolDefinition } from '../../types/tool';
import { ToolIcon } from './ToolIcons';
import { ToolCard } from './ToolCard';
import { Badge } from '../ui/Badge';
import { Breadcrumbs } from '../ui/Breadcrumbs';
import { WorkspaceContainer } from '../shell/WorkspacePrimitives';
import { TOOLS } from '../../lib/tools-data';

interface ToolLayoutProps {
  tool: ToolDefinition;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function ToolLayout({ tool, actions, children }: ToolLayoutProps) {
  const [isFavorite, setIsFavorite] = useState(false);

  // Track recently used tool & favorite status in localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('n1_client_tools_recent_v1');
      const recents: string[] = stored ? JSON.parse(stored) : [];
      const updated = [tool.slug, ...recents.filter(s => s !== tool.slug)].slice(0, 10);
      localStorage.setItem('n1_client_tools_recent_v1', JSON.stringify(updated));

      const favRaw =
        localStorage.getItem('n1_client_tools_favs_v1') ||
        localStorage.getItem('n1_favorite_tools');
      const favs: string[] = favRaw ? JSON.parse(favRaw) : [];
      setIsFavorite(favs.includes(tool.slug));
    } catch {
      // LocalStorage access may fail in private mode
    }
  }, [tool.slug]);

  const handleToggleFavorite = () => {
    try {
      const favRaw =
        localStorage.getItem('n1_client_tools_favs_v1') ||
        localStorage.getItem('n1_favorite_tools');
      const existing: string[] = favRaw ? JSON.parse(favRaw) : [];
      const next = existing.includes(tool.slug)
        ? existing.filter(s => s !== tool.slug)
        : [tool.slug, ...existing];
      localStorage.setItem('n1_client_tools_favs_v1', JSON.stringify(next));
      localStorage.setItem('n1_favorite_tools', JSON.stringify(next));
      setIsFavorite(next.includes(tool.slug));
      window.dispatchEvent(new Event('storage'));
    } catch {
      // Ignore storage access errors
    }
  };

  // Find up to 3 related tools in the same category
  const relatedTools = TOOLS.filter(
    t => t.category === tool.category && t.slug !== tool.slug
  ).slice(0, 3);

  const categoryLabels: Record<string, string> = {
    developer: 'Developer',
    text: 'Text Utilities',
    calculator: 'Calculators',
    image: 'Image & PDF',
  };

  return (
    <WorkspaceContainer size="wide" className="py-5 sm:py-8">
      {/* ── Breadcrumbs & Back Navigation ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/tools"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-lg border border-n1-border bg-n1-surface hover:bg-n1-surface-raised text-xs font-semibold text-n1-text-primary transition-colors focus-ring shrink-0"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span>All Tools</span>
          </Link>

          <div className="hidden sm:block min-w-0">
            <Breadcrumbs
              items={[
                { label: 'Home', href: '/' },
                { label: 'Tools', href: '/tools' },
                {
                  label: categoryLabels[tool.category] || tool.category,
                  href: `/tools?category=${tool.category}`,
                },
                { label: tool.title },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? 'Remove tool from favorites' : 'Pin tool to favorites'}
            className={
              isFavorite
                ? 'min-h-[38px] px-2.5 py-1 rounded-lg border border-n1-warning-border bg-n1-warning-soft text-n1-warning-text text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer focus-ring'
                : 'min-h-[38px] px-2.5 py-1 rounded-lg border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer focus-ring'
            }
          >
            <span>{isFavorite ? '★ Saved' : '☆ Favorite'}</span>
          </button>

          {/* Client-Side Privacy Pill */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-n1-tools-soft text-n1-tools border border-n1-tools-border">
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <span className="hidden sm:inline">100% Client-Side • Zero Data Upload</span>
            <span className="sm:hidden">Local</span>
          </div>
        </div>
      </div>

      {/* ── Tool Header ── */}
      <div className="animate-in relative rounded-panel p-6 sm:p-8 mb-8 border border-n1-border bg-n1-surface shadow-n1-sm overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0 flex items-center justify-center w-14 h-14 rounded-xl bg-n1-tools-soft border border-n1-tools-border text-n1-tools shadow-inner">
              <ToolIcon name={tool.icon} className="w-7 h-7" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-n1-text-primary">
                  {tool.title}
                </h1>
                <Badge variant="primary" size="sm">
                  {categoryLabels[tool.category] || tool.category}
                </Badge>
                {tool.badge && (
                  <Badge variant={tool.badge === 'Popular' ? 'gold' : 'outline'} size="sm">
                    {tool.badge}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-n1-text-secondary max-w-3xl leading-relaxed">
                {tool.description}
              </p>
            </div>
          </div>

          {/* Action buttons (Clear, Sample, Copy, etc.) */}
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {actions}
            </div>
          )}
        </div>
      {/* ── Main Tool Workspace (outer RootLayout provides single <main> landmark) ── */}
      </div>
      <section aria-label="Tool workspace" className="mb-14">
        {children}
      </section>

      {/* ── Privacy Reassurance Footer ── */}
      <div className="rounded-xl border border-n1-border bg-n1-surface-raised p-4 sm:p-5 mb-12 flex flex-col sm:flex-row items-center gap-4 text-xs text-n1-text-secondary">
        <div className="w-9 h-9 rounded-lg bg-n1-tools-soft text-n1-tools border border-n1-tools-border flex items-center justify-center flex-shrink-0">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <div className="flex-1 text-center sm:text-left">
          <span className="font-semibold text-n1-text-primary block sm:inline mr-2">
            Local Security Guarantee:
          </span>
          This tool runs entirely in your browser using client-side JavaScript, Web Workers, and Canvas APIs. No text, credentials, keys, or image pixels are ever sent to our servers.
        </div>
      </div>

      {/* ── Related Tools ── */}
      {relatedTools.length > 0 && (
        <section className="pt-8 border-t border-n1-border-subtle">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-n1-text-primary">
              More {categoryLabels[tool.category] || tool.category}
            </h2>
            <Link
              href={`/tools?category=${tool.category}`}
              className="text-xs text-n1-accent-text hover:underline font-medium transition-colors"
            >
              View all &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {relatedTools.map(related => (
              <ToolCard key={related.slug} tool={related} />
            ))}
          </div>
        </section>
      )}
    </WorkspaceContainer>
  );
}
