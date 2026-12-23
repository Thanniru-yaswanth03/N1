'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme, Theme } from '../theme-provider';
import { Button } from './Button';
import { cn } from '../../lib/utils';
import { RecentDropsDrawer } from '../drop/RecentDropsDrawer';
import { BrandLogo, BrandPillar } from '../brand/BrandLogo';
import { GraphicsSettingsControl } from '../spatial/GraphicsSettingsControl';
import { useShell } from '../shell/ShellProvider';
import { openClipboardDrawer, useClipboardItems } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer, useProcessingJobs } from '../../lib/activity/activity-manager';
import { useOfflinePwaState } from '../../lib/pwa/offline-manager';
import { useCommandShortcutLabel } from '../../hooks/useCommandShortcutLabel';

export function Navbar() {
  const pathname = usePathname();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { showNavbar, showDesktopSidebar, sidebarCollapsed, activePillar, setMobileDrawerOpen } = useShell();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeDropdownOpen, setThemeDropdownOpen] = useState(false);
  const [recentDropsOpen, setRecentDropsOpen] = useState(false);
  const [isDesktopLg, setIsDesktopLg] = useState(false);
  const { stats: clipStats } = useClipboardItems();
  const { summary: jobSummary } = useProcessingJobs();
  const pwa = useOfflinePwaState();
  const { keycap: shortcutKeycap, readable: shortcutReadable } = useCommandShortcutLabel();

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopLg(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setMobileDrawerOpen(mobileMenuOpen);
    return () => setMobileDrawerOpen(false);
  }, [mobileMenuOpen, setMobileDrawerOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setThemeDropdownOpen(false);
    setRecentDropsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen && !themeDropdownOpen) return;
    const originalOverflow = mobileMenuOpen ? document.body.style.overflow : '';
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setThemeDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (mobileMenuOpen) {
        document.body.style.overflow = originalOverflow;
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen, themeDropdownOpen]);

  if (!showNavbar) {
    return null;
  }

  const pillarTitle =
    pathname?.startsWith('/workspace')
      ? 'Multi-Tool Workspace'
      : pathname?.startsWith('/dashboard')
        ? 'Personal Dashboard'
        : pathname?.startsWith('/inspect')
          ? 'N1 Lens File Inspector'
          : activePillar === 'drop'
            ? 'Drop Transfer'
            : activePillar === 'board'
              ? 'Study Board'
              : activePillar === 'duel'
                ? 'Quably Duel'
                : activePillar === 'tools'
                  ? 'Tools Studio'
                  : 'N1 Workspace';

  const navLinks: Array<{
    href: string;
    label: string;
    pillar: BrandPillar;
    active?: boolean;
  }> = [
    { href: '/drop', label: 'Drop', pillar: 'drop', active: activePillar === 'drop' },
    { href: '/board', label: 'Study Board', pillar: 'board', active: activePillar === 'board' },
    { href: '/duel', label: 'Quably Duel', pillar: 'duel', active: activePillar === 'duel' },
    { href: '/tools', label: 'Tools', pillar: 'tools', active: activePillar === 'tools' },
  ];

  const themeOptions: Array<{ value: Theme; label: string; icon: React.ReactNode }> = [
    {
      value: 'dark',
      label: 'Dark',
      icon: (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
        </svg>
      ),
    },
    {
      value: 'light',
      label: 'Light',
      icon: (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 9h-1m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      value: 'system',
      label: 'System',
      icon: (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
  ];

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-header flex justify-center pt-[calc(0.75rem+env(safe-area-inset-top,0px))] px-3 sm:px-4 pointer-events-none transition-[left] duration-200',
        showDesktopSidebar && (sidebarCollapsed ? 'lg:left-[68px]' : 'lg:left-[236px]')
      )}
    >
      <div
        className={cn(
          'w-full h-[60px] px-3 sm:px-5 rounded-xl border border-n1-border bg-n1-nav-bg backdrop-blur-md shadow-md flex items-center justify-between gap-2 pointer-events-auto transition-colors duration-200',
          showDesktopSidebar ? 'max-w-[1360px]' : 'max-w-[1120px]'
        )}
      >
        {/* Brand / Logo (hidden on lg+ when AppSidebar already displays brand, replaced with context pill) */}
        <Link
          href="/"
          className={cn(
            'inline-flex items-center min-h-[40px] px-1 rounded-lg group shrink-0 focus-ring',
            showDesktopSidebar && 'lg:hidden'
          )}
        >
          <BrandLogo size="md" pillar={activePillar} showStudioBadge={false} />
        </Link>

        {showDesktopSidebar && (
          <div className="hidden lg:inline-flex items-center gap-2 min-w-0">
            <span className="text-xs font-mono uppercase tracking-wider text-n1-text-muted">
              Workspace
            </span>
            <span className="text-n1-border-strong">/</span>
            <span className="text-sm font-semibold text-n1-text-primary truncate">
              {pillarTitle}
            </span>
          </div>
        )}

        {/* Tablet & Non-Sidebar Desktop Navigation Links (omitted from DOM on lg+ when AppSidebar renders) */}
        {!(showDesktopSidebar && isDesktopLg) && (
          <nav
            aria-label="Primary navigation"
            className={cn(
              'hidden md:flex items-center gap-0.5 lg:gap-1.5 text-xs lg:text-sm font-medium shrink-0',
              showDesktopSidebar && 'lg:hidden'
            )}
          >
            {navLinks.map(link => (
              <Link
                key={link.label}
                href={link.href}
                aria-current={link.active ? 'page' : undefined}
                className={cn(
                  'px-2 lg:px-3 py-1.5 rounded-lg transition-colors duration-150 focus-ring whitespace-nowrap',
                  link.active
                    ? 'bg-n1-accent-soft text-n1-accent-text font-semibold border border-n1-accent-border'
                    : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised border border-transparent'
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0">
          {!pwa.isOnline && (
            <Link
              href="/privacy"
              data-testid="navbar-offline-badge"
              title="Offline Mode active — network features paused. Open Privacy Center."
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-n1-warning-soft border border-n1-warning-border text-[11px] font-semibold text-n1-warning-text focus-ring"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-n1-warning shrink-0" aria-hidden="true" />
              <span>Offline</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('n1:open-command-palette'))}
            aria-label={`Open command palette search (${shortcutReadable})`}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] px-2.5 py-1.5 text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer',
              showDesktopSidebar && 'lg:hidden'
            )}
            title={`Quick Launcher (${shortcutReadable})`}
          >
            <svg className="w-4 h-4 text-n1-text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span className="hidden xl:inline text-[11px] text-n1-text-secondary">Search</span>
            <kbd className="hidden xl:inline text-[10px] font-mono px-1 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted">
              {shortcutKeycap}
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => openClipboardDrawer()}
            aria-label="Open N1 Clipboard shelf"
            title="N1 Clipboard Shelf"
            className={cn(
              'hidden sm:inline-flex items-center justify-center gap-1 min-w-[40px] min-h-[40px] px-2.5 py-1.5 text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer',
              showDesktopSidebar && 'lg:hidden'
            )}
          >
            <svg className="w-3.5 h-3.5 text-n1-text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <span className="hidden xl:inline text-[11px]">Shelf</span>
            {clipStats.count > 0 && (
              <span className="text-[10px] font-mono px-1 rounded bg-n1-surface-recessed text-n1-accent-text">
                {clipStats.count}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openActivityDrawer()}
            aria-label="Open N1 Activity background task manager"
            title="N1 Activity Task Manager"
            className={cn(
              'hidden sm:inline-flex items-center justify-center gap-1 min-w-[40px] min-h-[40px] px-2.5 py-1.5 text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer',
              showDesktopSidebar && 'lg:hidden'
            )}
          >
            <svg className="w-3.5 h-3.5 text-n1-accent-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <span className="hidden xl:inline text-[11px]">Tasks</span>
            {(jobSummary.running > 0 || jobSummary.queued > 0) && (
              <span className="text-[10px] font-mono px-1 rounded bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border">
                {jobSummary.running + jobSummary.queued}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setRecentDropsOpen(true)}
            aria-label="View recent drops stored on this device"
            className="hidden sm:inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] px-2 lg:px-3 py-1.5 text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer"
            title="My Recent Drops (Client-side)"
          >
            <svg className="w-3.5 h-3.5 text-n1-text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="hidden lg:inline">Recent Drops</span>
          </button>

          {/* Graphics Quality Selector (Desktop/Tablet bar; mobile uses Drawer) */}
          <GraphicsSettingsControl variant="popover" className="hidden sm:block" />

          {/* Theme Selector */}
          <div className={cn('relative', showDesktopSidebar && 'lg:hidden')}>
            <button
              type="button"
              onClick={() => setThemeDropdownOpen(!themeDropdownOpen)}
              aria-label={`Current theme: ${theme}. Click to change theme.`}
              aria-expanded={themeDropdownOpen}
              aria-haspopup="menu"
              className="min-w-[40px] min-h-[40px] p-2 inline-flex items-center justify-center text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer"
            >
              {resolvedTheme === 'dark' ? (
                <svg className="w-4 h-4 text-n1-accent-text" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-n1-warning-text" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 9h-1m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              )}
            </button>

            {themeDropdownOpen && (
              <>
                <div className="fixed inset-0 z-dropdown" onClick={() => setThemeDropdownOpen(false)} />
                <div
                  role="menu"
                  aria-label="Theme mode selector"
                  className="absolute right-0 mt-2 w-36 rounded-xl bg-n1-surface-raised border border-n1-border shadow-lg py-1 z-popover text-xs n1-slide-down"
                >
                  {themeOptions.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === opt.value}
                      onClick={() => {
                        setTheme(opt.value);
                        setThemeDropdownOpen(false);
                      }}
                      className={cn(
                        'w-full flex items-center gap-2 min-h-[36px] px-3 py-2 text-left transition-colors focus-ring cursor-pointer',
                        theme === opt.value
                          ? 'text-n1-accent-text font-bold bg-n1-accent-soft'
                          : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-overlay'
                      )}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                      {theme === opt.value && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-n1-accent" />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <Link href="/drop" className="hidden lg:inline-flex shrink-0">
            <Button variant="primary" size="sm">
              Create Drop →
            </Button>
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className="md:hidden min-w-[40px] min-h-[40px] p-2 inline-flex items-center justify-center text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer"
          >
            {mobileMenuOpen ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 bg-[var(--n1-backdrop)] backdrop-blur-xs z-backdrop md:hidden pointer-events-auto"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="md:hidden fixed top-[calc(76px+env(safe-area-inset-top,0px))] left-3 right-3 max-h-[calc(100dvh-92px)] overflow-y-auto z-modal p-4 rounded-xl bg-n1-surface-raised border border-n1-border shadow-lg pointer-events-auto n1-slide-down">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
              {navLinks.map(link => (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'px-3.5 py-2.5 min-h-[44px] flex items-center rounded-lg text-sm font-semibold transition-colors focus-ring',
                    link.active
                      ? 'bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border'
                      : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface'
                  )}
                >
                  {link.label}
                </Link>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/workspace"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'px-3 py-2.5 min-h-[44px] flex items-center justify-center rounded-lg border text-xs font-semibold transition-colors focus-ring',
                    pathname?.startsWith('/workspace')
                      ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border'
                      : 'bg-n1-surface border-n1-border text-n1-text-primary'
                  )}
                >
                  Workspace
                </Link>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'px-3 py-2.5 min-h-[44px] flex items-center justify-center rounded-lg border text-xs font-semibold transition-colors focus-ring',
                    pathname?.startsWith('/dashboard')
                      ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border'
                      : 'bg-n1-surface border-n1-border text-n1-text-primary'
                  )}
                >
                  Dashboard
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Link
                  href="/inspect"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'px-2 py-2.5 min-h-[44px] flex items-center justify-center rounded-lg border text-xs font-semibold transition-colors focus-ring',
                    pathname?.startsWith('/inspect')
                      ? 'bg-n1-tools-soft text-n1-tools border-n1-tools-border'
                      : 'bg-n1-surface border-n1-border text-n1-text-primary'
                  )}
                >
                  N1 Lens
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openClipboardDrawer();
                  }}
                  className="px-2 py-2.5 min-h-[44px] flex items-center justify-center rounded-lg border border-n1-border bg-n1-surface text-xs font-semibold text-n1-text-primary cursor-pointer"
                >
                  Shelf ({clipStats.count})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openActivityDrawer();
                  }}
                  className="px-2 py-2.5 min-h-[44px] flex items-center justify-center rounded-lg border border-n1-border bg-n1-surface text-xs font-semibold text-n1-text-primary cursor-pointer"
                >
                  Tasks ({jobSummary.running + jobSummary.queued})
                </button>
              </div>
              <div className="pt-2 border-t border-n1-border-subtle mt-1 space-y-2">
                <details className="rounded-lg border border-n1-border bg-n1-surface/70 px-3 py-2">
                  <summary className="text-xs font-semibold text-n1-text-primary cursor-pointer list-none flex items-center justify-between min-h-[32px]">
                    <span>Graphics &amp; Motion Quality</span>
                    <span className="text-[11px] font-mono text-n1-text-muted">Configure ▾</span>
                  </summary>
                  <div className="pt-2">
                    <GraphicsSettingsControl variant="panel" />
                  </div>
                </details>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setRecentDropsOpen(true);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 rounded-lg border border-n1-border text-n1-text-primary text-sm font-semibold hover:bg-n1-surface transition-colors focus-ring cursor-pointer"
                >
                  <svg className="w-4 h-4 text-n1-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>My Recent Drops</span>
                </button>
                <Link
                  href="/privacy"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'w-full min-h-[44px] flex items-center justify-center py-2.5 rounded-lg border text-sm font-semibold transition-colors focus-ring',
                    pathname?.startsWith('/privacy')
                      ? 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border'
                      : 'border-n1-border text-n1-text-primary hover:bg-n1-surface'
                  )}
                >
                  Privacy Center &amp; Offline
                </Link>
                <Link
                  href="/drop"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[44px] flex items-center justify-center py-2.5 rounded-lg bg-n1-accent text-n1-accent-fg text-sm font-semibold hover:bg-n1-accent-hover transition-colors focus-ring"
                >
                  Create Drop →
                </Link>
              </div>
            </nav>
          </div>
        </>
      )}

      <RecentDropsDrawer isOpen={recentDropsOpen} onClose={() => setRecentDropsOpen(false)} />
    </header>
  );
}
