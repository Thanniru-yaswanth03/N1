'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogo } from '../brand/BrandLogo';
import { TOOLS } from '../../lib/tools-data';
import { PageTransition } from '../motion/PageTransition';
import { cn } from '../../lib/utils';
import { useShell } from '../shell/ShellProvider';
import { AppSidebar } from '../shell/AppSidebar';
import { MobileBottomNav } from '../shell/MobileBottomNav';
import { GlobalFlowNotices } from '../activity/GlobalFlowNotices';

/**
 * Context-aware desktop sidebar and mobile bottom dock chrome driven by ShellProvider.
 */
export function ShellNavigationChrome() {
  const {
    showDesktopSidebar,
    sidebarCollapsed,
    toggleSidebar,
    activePillar,
  } = useShell();

  if (!showDesktopSidebar) {
    return null;
  }

  return (
    <AppSidebar
      collapsed={sidebarCollapsed}
      onToggleCollapse={toggleSidebar}
      activePillar={activePillar}
    />
  );
}

/**
 * Context-aware bottom navigation dock for mobile screens (< md).
 */
export function ShellBottomChrome() {
  const { showMobileBottomNav } = useShell();
  if (!showMobileBottomNav) {
    return null;
  }
  return <MobileBottomNav />;
}

/**
 * Route-aware main landmark shell that adapts top/side/bottom offsets across Portal,
 * Workspace, Tool Workspace, Fullscreen Board, Focused Duel, and Admin modes.
 */
export function MainShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const {
    mode,
    showMobileBottomNav,
    desktopOffsetClass,
  } = useShell();

  const isFrameless = mode === 'board-fullscreen' || mode === 'admin';
  const isToolkitRoute = pathname === '/' || pathname === '/tools';

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={cn(
        'flex-1 outline-none transition-[padding] duration-200',
        isFrameless
          ? 'min-h-[100dvh]'
          : isToolkitRoute
            ? 'n1-tk-scope n1-tk-surface pb-0 pt-0'
            : cn(
                'pt-20 sm:pt-24',
                showMobileBottomNav ? 'pb-24 md:pb-14' : 'pb-14',
                desktopOffsetClass
              )
      )}
    >
      {mode === 'board-fullscreen' ? (
        children
      ) : (
        <>
          <GlobalFlowNotices />
          <PageTransition>{children}</PageTransition>
        </>
      )}
    </main>
  );
}

/**
 * Global semantic footer omitted inside full-viewport Study Board rooms and aligned
 * with the desktop sidebar rail when visible.
 */
export function SiteFooter() {
  const pathname = usePathname() || '/';
  const {
    showFooter,
    showMobileBottomNav,
    desktopOffsetClass,
  } = useShell();

  if (!showFooter) {
    return null;
  }

  if (pathname === '/' || pathname === '/tools') {
    return (
      <footer
        className="n1-tk-scope n1-tk-surface"
        style={{ borderTop: '1px solid var(--tk-rule)' }}
      >
        <div className="n1-tk-boundary flex flex-wrap items-center justify-between gap-4 py-7 min-h-[92px]">
          <span
            className="font-mono text-[0.8rem]"
            style={{ color: 'var(--tk-sub)' }}
          >
            N1 <span className="px-2" style={{ color: 'var(--tk-mark)' }}>/</span> Privacy-first tools
          </span>
          <nav aria-label="More" className="flex flex-wrap items-center gap-6 text-[0.88rem]">
            <Link href="/privacy" className="n1-tk-plain-link !min-h-[44px] sm:!min-h-0">Offline tools</Link>
            <Link href="/workspace" className="n1-tk-plain-link !min-h-[44px] sm:!min-h-0">Workspace</Link>
            <Link href="/flow" className="n1-tk-plain-link !min-h-[44px] sm:!min-h-0">Flow</Link>
            <Link href="/help" className="n1-tk-plain-link !min-h-[44px] sm:!min-h-0">Help</Link>
            <Link href="/privacy" className="n1-tk-plain-link !min-h-[44px] sm:!min-h-0">Privacy</Link>
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer
      className={cn(
        'border-t border-n1-border bg-n1-surface-recessed/70 pt-12 px-4 sm:px-6 transition-[padding] duration-200',
        showMobileBottomNav ? 'pb-24 md:pb-8' : 'pb-8',
        desktopOffsetClass
      )}
    >
      <div className="max-w-[1120px] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
          {/* Brand & Mission */}
          <div className="md:col-span-1 space-y-3">
            <BrandLogo size="md" />
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              Zero-account workspace for ephemeral transfers, live whiteboards, 1v1 duels,
              and browser-local developer tools.
            </p>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-n1-surface border border-n1-border text-[11px] text-n1-text-secondary font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-n1-success" aria-hidden="true" />
              <span>Ephemeral Storage • Auto Wipe</span>
            </div>
          </div>

          {/* Column 1: Products */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Products
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/drop" className="hover:text-n1-accent-text transition-colors">
                  Ephemeral Drop
                </a>
              </li>
              <li>
                <a href="/tools" className="hover:text-n1-accent-text transition-colors">
                  Developer Toolbox ({TOOLS.length})
                </a>
              </li>
              <li>
                <a href="/board" className="hover:text-n1-accent-text transition-colors">
                  Collaborative Whiteboard
                </a>
              </li>
              <li>
                <a href="/duel" className="hover:text-n1-accent-text transition-colors">
                  1v1 Quiz Battles
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Security & Privacy */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Security &amp; Privacy
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/privacy" className="hover:text-n1-accent-text transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms" className="hover:text-n1-accent-text transition-colors">
                  Terms of Service
                </a>
              </li>
              <li className="flex items-center gap-1.5 text-n1-text-secondary">
                <span className="text-n1-success-text" aria-hidden="true">
                  ✓
                </span>
                <span>Expires automatically</span>
              </li>
              <li className="flex items-center gap-1.5 text-n1-text-secondary">
                <span className="text-n1-success-text" aria-hidden="true">
                  ✓
                </span>
                <span>Password-protected links</span>
              </li>
            </ul>
          </div>

          {/* Column 3: Resources & Admin */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-n1-text-primary">
              Resources
            </h3>
            <ul className="space-y-2 text-xs text-n1-text-secondary">
              <li>
                <a href="/help" className="hover:text-n1-accent-text transition-colors">
                  Help &amp; Documentation
                </a>
              </li>
              <li>
                <a href="/design-system" className="hover:text-n1-text-primary transition-colors">
                  Design System Showcase
                </a>
              </li>
              <li>
                <a href="/admin/login" className="hover:text-n1-text-primary transition-colors">
                  Moderation Console
                </a>
              </li>
              <li>
                <span className="text-n1-text-muted">Status: Operational</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-n1-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-n1-text-muted text-center sm:text-left">
          <p>© 2026 N1 Platform. Built for zero-account sharing and local tools.</p>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4">
            <a href="/privacy" className="hover:text-n1-text-primary transition-colors">
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms" className="hover:text-n1-text-primary transition-colors">
              Terms of Service
            </a>
            <span aria-hidden="true">·</span>
            <span>Auto-expiring links</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
