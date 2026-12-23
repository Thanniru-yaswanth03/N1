'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogo, BrandMark, type BrandPillar } from '../brand/BrandLogo';
import { TOOLS } from '../../lib/tools-data';
import { useTheme } from '../theme-provider';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { useActivityPreferences } from '../../lib/preferences/activity-store';
import { useWorkspaceState } from '../../lib/workspace/workspace-store';
import { openClipboardDrawer, useClipboardItems } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer, useProcessingJobs } from '../../lib/activity/activity-manager';
import { useOfflinePwaState } from '../../lib/pwa/offline-manager';
import { useCommandShortcutLabel } from '../../hooks/useCommandShortcutLabel';
import { cn } from '../../lib/utils';

interface SidebarQuickTool {
  slug: string;
  title: string;
  kind: 'fav' | 'recent';
}

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activePillar: BrandPillar;
}

const PRIMARY_ITEMS: Array<{
  href: string;
  label: string;
  pillar: BrandPillar;
  match: (p: string) => boolean;
  badge?: string;
  iconPath: string;
}> = [
  {
    href: '/',
    label: 'Portal',
    pillar: 'core',
    match: p => p === '/',
    iconPath: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    href: '/drop',
    label: 'Drop',
    pillar: 'drop',
    match: p => p === '/drop' || p.startsWith('/drop/') || p.startsWith('/d/'),
    iconPath: 'M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12',
  },
  {
    href: '/board',
    label: 'Study Board',
    pillar: 'board',
    match: p => p === '/board' || p.startsWith('/board/'),
    iconPath: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
  },
  {
    href: '/duel',
    label: 'Quably Duel',
    pillar: 'duel',
    match: p => p === '/duel' || p.startsWith('/duel/'),
    iconPath: 'M13 10V3L4 14h7v7l9-11h-7z',
  },
  {
    href: '/tools',
    label: 'Tools',
    pillar: 'tools',
    match: p => p === '/tools' || p.startsWith('/tools/'),
    badge: String(TOOLS.length),
    iconPath: 'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
  },
  {
    href: '/workspace',
    label: 'Workspace',
    pillar: 'core',
    match: p => p.startsWith('/workspace'),
    iconPath: 'M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm8 0v15',
  },
  {
    href: '/dashboard',
    label: 'Dashboard',
    pillar: 'core',
    match: p => p.startsWith('/dashboard'),
    iconPath: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v3a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10-3a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 01-1 1h-4a1 1 0 01-1-1v-7z',
  },
  {
    href: '/studio/image',
    label: 'Image Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/image'),
    iconPath: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    href: '/studio/pdf',
    label: 'PDF Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/pdf'),
    iconPath: 'M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z',
  },
  {
    href: '/studio/developer',
    label: 'Dev Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/developer'),
    iconPath: 'M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4',
  },
  {
    href: '/studio/file',
    label: 'File Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/file'),
    iconPath: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
  },
  {
    href: '/studio/ocr',
    label: 'OCR Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/ocr'),
    iconPath: 'M4 7V5a1 1 0 011-1h2M20 7V5a1 1 0 00-1-1h-2M4 17v2a1 1 0 001 1h2M20 17v2a1 1 0 01-1 1h-2M7 12h10',
  },
  {
    href: '/studio/media',
    label: 'Media Studio',
    pillar: 'tools',
    match: p => p.startsWith('/studio/media'),
    iconPath: 'M9 19V6l12-3v13M9 19c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm12-3c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2z',
  },
  {
    href: '/flow',
    label: 'N1 Flow',
    pillar: 'tools',
    match: p => p.startsWith('/flow'),
    iconPath: 'M5 12h4m6 0h4M9 12a2 2 0 100-4 2 2 0 000 4zm6 0a2 2 0 100 4 2 2 0 000-4z',
  },
  {
    href: '/inspect',
    label: 'N1 Lens',
    pillar: 'tools',
    match: p => p.startsWith('/inspect'),
    iconPath: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7',
  },
  {
    href: '/pair',
    label: 'Pair Device',
    pillar: 'core',
    match: p => p.startsWith('/pair'),
    iconPath: 'M3 4h6v6H3V4zm12 0h6v6h-6V4zM3 14h6v6H3v-6zm12 3h2m4 0h-2m-2-3v6',
  },
];

/**
 * Collapsible desktop navigation rail rendered on workspace and tool routes (`lg+`).
 * Exposes primary pillars, local favorite/recent tools, search, theme, graphics tier, and admin console.
 */
export function AppSidebar({
  collapsed,
  onToggleCollapse,
  activePillar,
}: AppSidebarProps) {
  const pathname = usePathname() || '/';
  const { resolvedTheme, toggleTheme } = useTheme();
  const { presetSpec } = useGraphicsQuality();
  const activity = useActivityPreferences();
  const ws = useWorkspaceState();
  const { stats: clipStats } = useClipboardItems();
  const { summary: jobSummary } = useProcessingJobs();
  const pwa = useOfflinePwaState();
  const { keycap: shortcutKeycap, readable: shortcutReadable } = useCommandShortcutLabel();
  const [quickTools, setQuickTools] = useState<SidebarQuickTool[]>([]);

  useEffect(() => {
    const picked: SidebarQuickTool[] = [];
    const seen = new Set<string>();
    for (const slug of activity.favorites) {
      const found = TOOLS.find(t => t.slug === slug);
      if (found && !seen.has(slug)) {
        seen.add(slug);
        picked.push({ slug, title: found.title, kind: 'fav' });
      }
      if (picked.length >= 3) break;
    }
    for (const slug of activity.recentTools) {
      if (picked.length >= 4) break;
      const found = TOOLS.find(t => t.slug === slug);
      if (found && !seen.has(slug)) {
        seen.add(slug);
        picked.push({ slug, title: found.title, kind: 'recent' });
      }
    }
    setQuickTools(picked);
  }, [activity.favorites, activity.recentTools]);

  return (
    <aside
      aria-label="Workspace navigation sidebar"
      data-testid="n1-desktop-sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'hidden lg:flex flex-col fixed top-0 left-0 bottom-0 z-header border-r border-n1-border bg-n1-surface/95 backdrop-blur-md transition-[width] duration-200 select-none',
        collapsed ? 'w-[68px]' : 'w-[236px]'
      )}
    >
      {/* Top Brand + Collapse Control */}
      <div
        className={cn(
          'h-[72px] flex items-center border-b border-n1-border-subtle px-3 shrink-0',
          collapsed ? 'justify-center' : 'justify-between gap-2'
        )}
      >
        <Link
          href="/"
          className="inline-flex items-center min-h-[40px] rounded-lg focus-ring"
          aria-label="N1 Home"
        >
          {collapsed ? (
            <BrandMark size="sm" pillar={activePillar} />
          ) : (
            <BrandLogo size="sm" pillar={activePillar} />
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse navigation sidebar"
            aria-expanded="true"
            title="Collapse sidebar"
            className="min-w-[36px] min-h-[36px] rounded-lg border border-n1-border-subtle bg-n1-surface-raised/80 text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center justify-center transition-colors focus-ring cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}
      </div>

      {/* Expand trigger when collapsed */}
      {collapsed && (
        <div className="px-2 pt-2.5 flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand navigation sidebar"
            aria-expanded="false"
            title="Expand sidebar"
            className="w-full min-h-[38px] rounded-lg border border-n1-border-subtle bg-n1-surface-raised/80 text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center justify-center transition-colors focus-ring cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      )}

      {/* Scrollable Navigation Content */}
      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        {/* Primary Pillars */}
        <nav aria-label="Workspace modules" className="space-y-1">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-n1-text-muted">
              Modules
            </div>
          )}
          {PRIMARY_ITEMS.map(item => {
            const active = item.match(pathname);
            const resolvedBadge =
              item.href === '/workspace' && ws.tabs.length > 0
                ? String(ws.tabs.length)
                : item.badge;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'flex items-center rounded-xl min-h-[42px] text-xs font-semibold transition-colors focus-ring border',
                  collapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2.5',
                  active
                    ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border shadow-n1-sm'
                    : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised border-transparent'
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.iconPath} />
                  </svg>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && resolvedBadge && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted">
                    {resolvedBadge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Quick-Access Favorite & Recent Tools */}
        {!collapsed && quickTools.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-n1-border-subtle">
            <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-n1-text-muted flex items-center justify-between">
              <span>Quick Tools</span>
              <Link href="/tools" className="text-n1-tools hover:underline font-sans normal-case">
                All
              </Link>
            </div>
            {quickTools.map(qt => {
              const href = `/tools/${qt.slug}`;
              const active = pathname === href;
              return (
                <Link
                  key={qt.slug}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center justify-between gap-2 px-2.5 min-h-[36px] rounded-lg text-xs transition-colors focus-ring',
                    active
                      ? 'bg-n1-tools-soft text-n1-tools font-semibold border border-n1-tools-border'
                      : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
                  )}
                >
                  <span className="truncate">{qt.title}</span>
                  <span className="text-[10px] font-mono text-n1-text-muted shrink-0">
                    {qt.kind === 'fav' ? '★' : '•'}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Utilities */}
      <div className="p-2.5 border-t border-n1-border-subtle space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => openClipboardDrawer()}
          aria-label="Open N1 Clipboard shelf"
          title="Open N1 Clipboard Shelf"
          className={cn(
            'w-full flex items-center min-h-[38px] rounded-lg text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            {!collapsed && <span>Shelf</span>}
          </span>
          {!collapsed && clipStats.count > 0 && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-accent-text">
              {clipStats.count}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => openActivityDrawer()}
          aria-label="Open N1 Activity background task manager"
          title="Open N1 Activity Task Manager"
          className={cn(
            'w-full flex items-center min-h-[38px] rounded-lg text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            {!collapsed && <span>Activity</span>}
          </span>
          {!collapsed && (jobSummary.running > 0 || jobSummary.queued > 0) && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text">
              {jobSummary.running + jobSummary.queued}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('n1:open-command-palette'))}
          aria-label={`Open command palette search (${shortcutReadable})`}
          title={`Quick Search (${shortcutReadable})`}
          className={cn(
            'w-full flex items-center min-h-[40px] rounded-lg text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            {!collapsed && <span>Search</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[10px] font-mono px-1 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted">
              {shortcutKeycap}
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Current theme: ${resolvedTheme}. Click to change theme.`}
          title={`Switch theme (active: ${resolvedTheme})`}
          className={cn(
            'w-full flex items-center min-h-[40px] rounded-lg text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-n1-accent shrink-0" aria-hidden="true" />
            {!collapsed && <span className="capitalize">{resolvedTheme} Theme</span>}
          </span>
          {!collapsed && <span className="text-[10px] font-mono text-n1-text-muted">Toggle</span>}
        </button>

        <Link
          href="/design-system"
          title={`Design System & Graphics (${presetSpec.label})`}
          className={cn(
            'w-full flex items-center min-h-[40px] rounded-lg text-xs font-medium transition-colors focus-ring',
            pathname === '/design-system'
              ? 'bg-n1-surface-raised text-n1-text-primary font-semibold'
              : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2 min-w-0">
            <svg className="w-4 h-4 shrink-0 text-n1-board" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            {!collapsed && <span className="truncate">UI &amp; 3D</span>}
          </span>
          {!collapsed && (
            <span className="text-[10px] font-mono text-n1-text-muted">{presetSpec.label}</span>
          )}
        </Link>

        <Link
          href="/privacy"
          title="Privacy Center & Offline Controls"
          data-testid="sidebar-privacy-link"
          className={cn(
            'w-full flex items-center min-h-[38px] rounded-lg text-xs font-medium transition-colors focus-ring',
            pathname === '/privacy'
              ? 'bg-n1-surface-raised text-n1-text-primary font-semibold'
              : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised',
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          )}
        >
          <span className="flex items-center gap-2 min-w-0">
            <svg className="w-4 h-4 shrink-0 text-n1-accent-text" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            {!collapsed && <span className="truncate">Privacy Center</span>}
          </span>
          {!collapsed && (
            <span className="text-[10px] font-mono text-n1-text-muted">
              {pwa.isOnline ? 'Local' : 'Offline'}
            </span>
          )}
        </Link>

        <Link
          href="/admin/login"
          title="Moderation Console"
          className={cn(
            'w-full flex items-center min-h-[38px] rounded-lg text-xs font-medium text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-raised transition-colors focus-ring',
            collapsed ? 'justify-center px-0' : 'gap-2 px-3'
          )}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          {!collapsed && <span>Admin</span>}
        </Link>
      </div>
    </aside>
  );
}
