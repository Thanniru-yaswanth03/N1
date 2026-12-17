'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import type { BrandPillar } from '../brand/BrandLogo';
import { TOOLS } from '../../lib/tools-data';
import { useActivityPreferences } from '../../lib/preferences/activity-store';
import { cn } from '../../lib/utils';

const FEATURED_SLUGS = ['image-converter', 'json-formatter', 'jpg-to-pdf', 'qr-code-generator'];

const PILLAR_DETAIL: Record<
  BrandPillar,
  {
    name: string;
    badge: string;
    summary: string;
    href: string;
    cta: string;
    accentClass: string;
  }
> = {
  core: {
    name: 'N1 Ecosystem',
    badge: 'Zero-Account',
    summary:
      'Switch modules below or inside the Spatial Core to preview Drop transfers, live Study Boards, Quably Duels, and 32 browser-local tools.',
    href: '/tools',
    cta: 'Explore Toolbox',
    accentClass: 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border',
  },
  drop: {
    name: 'Drop Studio',
    badge: 'Server-Mediated Ephemeral',
    summary:
      'Temporary server-stored transfers over HTTPS with salted bcryptjs passphrases, single-opening view limits, auto-expiry wipe, and 6-character recipient codes.',
    href: '/drop',
    cta: 'Launch Drop →',
    accentClass: 'bg-n1-drop-soft text-n1-drop border-n1-drop-border',
  },
  board: {
    name: 'Study Board',
    badge: 'Socket.IO Real-Time',
    summary:
      'Collaborative multi-user whiteboard with Host Moderation controls, presentation follow-mode, text blocks, shapes, PNG/SVG export.',
    href: '/board',
    cta: 'Open Study Board →',
    accentClass: 'bg-n1-board-soft text-n1-board border-n1-board-border',
  },
  duel: {
    name: 'Quably Duel',
    badge: '60s Live 1v1',
    summary:
      'Host or join rapid 60-second peer technical battles with live score sync, round timers, and zero account barrier.',
    href: '/duel',
    cta: 'Enter Duel Arena →',
    accentClass: 'bg-n1-duel-soft text-n1-duel border-n1-duel-border',
  },
  tools: {
    name: 'Tools Workbench',
    badge: `${TOOLS.length} Client-Side`,
    summary:
      'Batch HEIC/AAE/AVIF Image Converter, OCR, JSON/JWT/Regex, PDF assembly, and calculators processed locally in your browser.',
    href: '/tools',
    cta: `Browse ${TOOLS.length} Tools →`,
    accentClass: 'bg-n1-tools-soft text-n1-tools border-n1-tools-border',
  },
};

/**
 * Bidirectional Portal module dock synchronized with N1SpatialCore selection,
 * paired with local Favorites / Recently Used tools quick access.
 */
export function PortalQuickStudioDock({
  activePillar,
  onSelectPillar,
}: {
  activePillar: BrandPillar;
  onSelectPillar: (pillar: BrandPillar) => void;
}) {
  const { favorites: favSlugs, recentTools: recentSlugs } = useActivityPreferences();

  const quickTools = useMemo(() => {
    const picked: Array<{ slug: string; title: string; tag: string }> = [];
    const seen = new Set<string>();

    for (const s of favSlugs) {
      const t = TOOLS.find(item => item.slug === s);
      if (t && !seen.has(s)) {
        seen.add(s);
        picked.push({ slug: s, title: t.title, tag: 'Favorite' });
      }
      if (picked.length >= 2) break;
    }

    for (const s of recentSlugs) {
      if (picked.length >= 4) break;
      const t = TOOLS.find(item => item.slug === s);
      if (t && !seen.has(s)) {
        seen.add(s);
        picked.push({ slug: s, title: t.title, tag: 'Recent' });
      }
    }

    for (const s of FEATURED_SLUGS) {
      if (picked.length >= 4) break;
      const t = TOOLS.find(item => item.slug === s);
      if (t && !seen.has(s)) {
        seen.add(s);
        picked.push({ slug: s, title: t.title, tag: 'Local' });
      }
    }
    return picked;
  }, [favSlugs, recentSlugs]);

  const detail = PILLAR_DETAIL[activePillar] ?? PILLAR_DETAIL.core;

  return (
    <section
      aria-label="Active Module Preview & Quick Tools"
      data-testid="portal-quick-studio-dock"
      className="mt-8 rounded-2xl border border-n1-border bg-n1-surface p-4 sm:p-5 space-y-4"
    >
      {/* Synchronized Studio Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border',
                detail.accentClass
              )}
            >
              {detail.badge}
            </span>
            <h2 className="text-sm sm:text-base font-bold text-n1-text-primary">
              {detail.name}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-n1-text-secondary leading-relaxed max-w-2xl">
            {detail.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {(['core', 'drop', 'board', 'duel', 'tools'] as BrandPillar[]).map(pillar => {
            const active = activePillar === pillar;
            return (
              <button
                key={pillar}
                type="button"
                onClick={() => onSelectPillar(pillar)}
                aria-label={`Preview ${pillar} module`}
                aria-pressed={active}
                className={cn(
                  'min-h-[38px] px-2.5 py-1 rounded-lg border text-xs font-semibold capitalize transition-colors focus-ring cursor-pointer',
                  active
                    ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border'
                    : 'bg-n1-surface-recessed text-n1-text-secondary border-n1-border-subtle hover:text-n1-text-primary'
                )}
              >
                {pillar}
              </button>
            );
          })}
          <Link
            href={detail.href}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-n1-accent text-n1-bg text-xs font-bold inline-flex items-center hover:opacity-95 transition-opacity focus-ring"
          >
            {detail.cta}
          </Link>
          <Link
            href="/workspace"
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-semibold text-n1-text-primary hover:border-n1-accent-border inline-flex items-center focus-ring"
          >
            Workspace
          </Link>
          <Link
            href="/dashboard"
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-semibold text-n1-text-primary hover:border-n1-accent-border inline-flex items-center focus-ring"
          >
            Dashboard
          </Link>
        </div>
      </div>

      {/* Quick Tools / Favorites Strip (fixed height reservation to keep CLS clean) */}
      <div className="pt-3 border-t border-n1-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-h-[44px]">
        <span className="text-[11px] font-mono uppercase tracking-wider text-n1-text-muted shrink-0">
          Quick Utilities
        </span>
        <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {quickTools.map(tool => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className="inline-flex items-center justify-between gap-2 min-h-[38px] px-2.5 py-1 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed/70 hover:bg-n1-surface-raised text-xs text-n1-text-primary transition-colors focus-ring min-w-0"
            >
              <span className="truncate font-medium">{tool.title}</span>
              <span className="text-[10px] font-mono text-n1-tools shrink-0">{tool.tag}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
